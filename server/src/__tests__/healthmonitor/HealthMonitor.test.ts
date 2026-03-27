import { HealthMonitor } from '../../modules/healthmonitor/HealthMonitor';
import { ConnectionPool } from '../../modules/healthmonitor/ConnectionPool';

// Use fake timers for all tests so we can control time precisely
beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

// --------------- HealthMonitor ---------------

describe('HealthMonitor', () => {
  describe('startMonitoring / stopMonitoring', () => {
    it('adds device to monitored list on startMonitoring', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      hm.startMonitoring('device-1');
      expect(hm.getMonitoredDevices()).toContain('device-1');
    });

    it('removes device from monitored list on stopMonitoring', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      hm.startMonitoring('device-1');
      hm.stopMonitoring('device-1');
      expect(hm.getMonitoredDevices()).not.toContain('device-1');
    });

    it('startMonitoring is idempotent — does not add duplicate timers', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      hm.startMonitoring('device-1');
      hm.startMonitoring('device-1');
      expect(hm.getMonitoredDevices().filter((id) => id === 'device-1')).toHaveLength(1);
    });

    it('stopMonitoring on unknown device is a no-op', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      expect(() => hm.stopMonitoring('non-existent')).not.toThrow();
    });

    it('getMonitoredDevices returns empty array when no devices are monitored', () => {
      const hm = new HealthMonitor();
      expect(hm.getMonitoredDevices()).toEqual([]);
    });
  });

  describe('default values', () => {
    it('has default checkInterval of 15000ms', () => {
      const hm = new HealthMonitor();
      expect(hm.checkInterval).toBe(15_000);
    });

    it('has default offlineThreshold of 30000ms', () => {
      const hm = new HealthMonitor();
      expect(hm.offlineThreshold).toBe(30_000);
    });
  });

  describe('offline detection', () => {
    it('triggers onDeviceOffline callback when device exceeds offlineThreshold', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      const offlineDevices: string[] = [];
      hm.onDeviceOffline((id) => offlineDevices.push(id));

      hm.startMonitoring('device-1');

      // Advance time past offlineThreshold without recording a heartbeat
      jest.advanceTimersByTime(3000);

      expect(offlineDevices).toContain('device-1');
    });

    it('does NOT trigger offline callback when heartbeat is recorded within threshold', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 5000 });
      const offlineDevices: string[] = [];
      hm.onDeviceOffline((id) => offlineDevices.push(id));

      hm.startMonitoring('device-1');

      // Record heartbeat before threshold expires
      jest.advanceTimersByTime(2000);
      hm.recordHeartbeat('device-1');
      jest.advanceTimersByTime(2000);

      expect(offlineDevices).not.toContain('device-1');
    });

    it('stops triggering offline after stopMonitoring', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      const offlineDevices: string[] = [];
      hm.onDeviceOffline((id) => offlineDevices.push(id));

      hm.startMonitoring('device-1');
      hm.stopMonitoring('device-1');

      jest.advanceTimersByTime(5000);

      expect(offlineDevices).not.toContain('device-1');
    });
  });

  describe('recordHeartbeat', () => {
    it('updates last heartbeat time, preventing offline detection', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 3000 });
      const offlineDevices: string[] = [];
      hm.onDeviceOffline((id) => offlineDevices.push(id));

      hm.startMonitoring('device-1');

      // Keep recording heartbeats every 1.5s — always within 3s threshold
      jest.advanceTimersByTime(1500);
      hm.recordHeartbeat('device-1');
      jest.advanceTimersByTime(1500);
      hm.recordHeartbeat('device-1');
      jest.advanceTimersByTime(1500);
      hm.recordHeartbeat('device-1');

      expect(offlineDevices).not.toContain('device-1');
    });
  });

  describe('multi-device independence', () => {
    it('one device going offline does not affect other monitored devices', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      const offlineDevices: string[] = [];
      hm.onDeviceOffline((id) => offlineDevices.push(id));

      hm.startMonitoring('device-1'); // will go offline
      hm.startMonitoring('device-2'); // will stay alive

      // Keep device-2 alive with heartbeats
      jest.advanceTimersByTime(1000);
      hm.recordHeartbeat('device-2');
      jest.advanceTimersByTime(1000);
      hm.recordHeartbeat('device-2');
      jest.advanceTimersByTime(1000);

      // device-1 should be offline, device-2 should still be monitored
      expect(offlineDevices).toContain('device-1');
      expect(hm.getMonitoredDevices()).toContain('device-2');
    });

    it('stopping one device does not affect other devices', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      hm.startMonitoring('device-1');
      hm.startMonitoring('device-2');
      hm.startMonitoring('device-3');

      hm.stopMonitoring('device-2');

      expect(hm.getMonitoredDevices()).toContain('device-1');
      expect(hm.getMonitoredDevices()).not.toContain('device-2');
      expect(hm.getMonitoredDevices()).toContain('device-3');
    });

    it('multiple devices can be monitored simultaneously', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });
      hm.startMonitoring('device-1');
      hm.startMonitoring('device-2');
      hm.startMonitoring('device-3');

      const monitored = hm.getMonitoredDevices();
      expect(monitored).toContain('device-1');
      expect(monitored).toContain('device-2');
      expect(monitored).toContain('device-3');
      expect(monitored).toHaveLength(3);
    });
  });

  describe('timer error handling', () => {
    it('restarts monitoring after timer callback throws an error', () => {
      const hm = new HealthMonitor({ checkInterval: 1000, offlineThreshold: 2000 });

      // Spy on console.error to suppress output in tests
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      hm.startMonitoring('device-1');

      // Inject a faulty _checkDevice that throws once
      let callCount = 0;
      const original = (hm as unknown as { _checkDevice: (id: string) => void })._checkDevice.bind(hm);
      (hm as unknown as { _checkDevice: (id: string) => void })._checkDevice = (id: string) => {
        callCount++;
        if (callCount === 1) throw new Error('Simulated timer error');
        original(id);
      };

      // Advance time to trigger the timer
      jest.advanceTimersByTime(1500);

      // Device should still be in monitored list after restart
      expect(hm.getMonitoredDevices()).toContain('device-1');
      expect(consoleSpy).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });
  });
});

// --------------- ConnectionPool ---------------

describe('ConnectionPool', () => {
  describe('acquire', () => {
    it('acquires a slot successfully when under capacity', () => {
      const pool = new ConnectionPool({ maxConnections: 5 });
      expect(pool.acquire('device-1')).toBe(true);
    });

    it('returns false when at capacity', () => {
      const pool = new ConnectionPool({ maxConnections: 2 });
      pool.acquire('device-1');
      pool.acquire('device-2');
      expect(pool.acquire('device-3')).toBe(false);
    });

    it('acquire is idempotent for the same device', () => {
      const pool = new ConnectionPool({ maxConnections: 2 });
      expect(pool.acquire('device-1')).toBe(true);
      expect(pool.acquire('device-1')).toBe(true); // already acquired
      expect(pool.getActiveCount()).toBe(1);
    });
  });

  describe('release', () => {
    it('releases a slot, allowing new acquisitions', () => {
      const pool = new ConnectionPool({ maxConnections: 1 });
      pool.acquire('device-1');
      expect(pool.isAtCapacity()).toBe(true);

      pool.release('device-1');
      expect(pool.isAtCapacity()).toBe(false);
      expect(pool.acquire('device-2')).toBe(true);
    });

    it('release on unknown device is a no-op', () => {
      const pool = new ConnectionPool({ maxConnections: 5 });
      expect(() => pool.release('non-existent')).not.toThrow();
      expect(pool.getActiveCount()).toBe(0);
    });
  });

  describe('getActiveCount', () => {
    it('returns 0 when no connections are active', () => {
      const pool = new ConnectionPool();
      expect(pool.getActiveCount()).toBe(0);
    });

    it('returns correct count after multiple acquires', () => {
      const pool = new ConnectionPool({ maxConnections: 10 });
      pool.acquire('device-1');
      pool.acquire('device-2');
      pool.acquire('device-3');
      expect(pool.getActiveCount()).toBe(3);
    });

    it('decrements count after release', () => {
      const pool = new ConnectionPool({ maxConnections: 10 });
      pool.acquire('device-1');
      pool.acquire('device-2');
      pool.release('device-1');
      expect(pool.getActiveCount()).toBe(1);
    });
  });

  describe('getMaxConnections', () => {
    it('returns default max of 10', () => {
      const pool = new ConnectionPool();
      expect(pool.getMaxConnections()).toBe(10);
    });

    it('returns configured max', () => {
      const pool = new ConnectionPool({ maxConnections: 5 });
      expect(pool.getMaxConnections()).toBe(5);
    });
  });

  describe('isAtCapacity', () => {
    it('returns false when under capacity', () => {
      const pool = new ConnectionPool({ maxConnections: 3 });
      pool.acquire('device-1');
      expect(pool.isAtCapacity()).toBe(false);
    });

    it('returns true when at capacity', () => {
      const pool = new ConnectionPool({ maxConnections: 2 });
      pool.acquire('device-1');
      pool.acquire('device-2');
      expect(pool.isAtCapacity()).toBe(true);
    });
  });

  describe('default max connections', () => {
    it('allows up to 10 devices by default', () => {
      const pool = new ConnectionPool();
      for (let i = 1; i <= 10; i++) {
        expect(pool.acquire(`device-${i}`)).toBe(true);
      }
      expect(pool.acquire('device-11')).toBe(false);
    });
  });
});
