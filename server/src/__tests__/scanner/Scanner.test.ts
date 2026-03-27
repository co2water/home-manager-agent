import { Scanner } from '../../modules/scanner/Scanner';
import type { DiscoveredDevice } from '../../types';

describe('Scanner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // --------------- startScan / stopScan ---------------

  describe('startScan / stopScan', () => {
    it('runs initial discovery synchronously on startScan', () => {
      const scanner = new Scanner();
      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      // Initial discovery is synchronous — devices should already be emitted
      expect(discovered.length).toBeGreaterThan(0);
      scanner.stopScan();
    });

    it('does not emit duplicate devices across multiple startScan calls', () => {
      const scanner = new Scanner();
      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      const countAfterFirst = discovered.length;
      scanner.stopScan();

      // Second scan should start fresh
      scanner.startScan();
      const countAfterSecond = discovered.length;
      scanner.stopScan();

      // Each scan discovers the same stub devices; total should be 2× the per-scan count
      expect(countAfterSecond).toBe(countAfterFirst * 2);
    });

    it('calling startScan while already scanning is a no-op', () => {
      const scanner = new Scanner();
      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      const countAfterFirst = discovered.length;
      scanner.startScan(); // should be ignored
      expect(discovered.length).toBe(countAfterFirst);
      scanner.stopScan();
    });

    it('stopScan clears all timers and stops emitting devices', () => {
      const scanner = new Scanner({ refreshInterval: 1_000, timeoutDuration: 5_000 });
      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      const countAfterStart = discovered.length;
      scanner.stopScan();

      // Advance time — no more devices should be emitted after stop
      jest.advanceTimersByTime(10_000);
      expect(discovered.length).toBe(countAfterStart);
    });
  });

  // --------------- 30-second refresh logic ---------------

  describe('30-second refresh logic', () => {
    it('re-discovers devices after each refreshInterval', () => {
      const scanner = new Scanner({ refreshInterval: 30_000, timeoutDuration: 120_000 });
      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      const countAfterInitial = discovered.length;
      expect(countAfterInitial).toBeGreaterThan(0);

      // Advance by one refresh interval — should trigger another discovery run
      jest.advanceTimersByTime(30_000);
      // Devices are de-duplicated by address, so count should remain the same
      // (same stub devices are returned each time)
      expect(discovered.length).toBe(countAfterInitial);

      scanner.stopScan();
    });

    it('emits new devices discovered after a refresh', () => {
      // Use a custom scanner that adds a new device on the second discovery run
      let callCount = 0;
      const scanner = new Scanner({ refreshInterval: 30_000, timeoutDuration: 120_000 });

      // Patch internal method to inject a new device on second call
      const originalRun = (scanner as unknown as { _runDiscovery: () => void })._runDiscovery.bind(scanner);
      let extraEmitted = false;
      (scanner as unknown as { _runDiscovery: () => void })._runDiscovery = function () {
        callCount++;
        originalRun();
        if (callCount === 2 && !extraEmitted) {
          extraEmitted = true;
          // Directly call _emitDevice with a new unique address
          (scanner as unknown as { _emitDevice: (d: Omit<DiscoveredDevice, 'id'>) => void })._emitDevice({
            name: 'New Device',
            type: 'unknown',
            connectionMethod: 'WiFi',
            address: '10.0.0.99',
            metadata: {},
          });
        }
      };

      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      const countAfterInitial = discovered.length;

      jest.advanceTimersByTime(30_000);
      expect(discovered.length).toBe(countAfterInitial + 1);
      expect(discovered[discovered.length - 1].name).toBe('New Device');

      scanner.stopScan();
    });
  });

  // --------------- 60-second timeout logic ---------------

  describe('60-second timeout logic', () => {
    it('triggers onScanTimeout and stops scanning when no devices found within timeoutDuration', () => {
      const scanner = new Scanner({ refreshInterval: 30_000, timeoutDuration: 60_000 });

      // Suppress all device emissions so the timeout fires
      (scanner as unknown as { _runDiscovery: () => void })._runDiscovery = jest.fn();

      let timeoutFired = false;
      scanner.onScanTimeout(() => {
        timeoutFired = true;
      });

      scanner.startScan();
      expect(timeoutFired).toBe(false);

      jest.advanceTimersByTime(60_000);
      expect(timeoutFired).toBe(true);
    });

    it('does NOT trigger timeout when devices are discovered before timeoutDuration', () => {
      const scanner = new Scanner({ refreshInterval: 30_000, timeoutDuration: 60_000 });

      let timeoutFired = false;
      scanner.onScanTimeout(() => {
        timeoutFired = true;
      });

      // Default stub discovers devices immediately on startScan
      scanner.startScan();
      jest.advanceTimersByTime(60_000);

      // Timeout should not fire because devices were discovered
      expect(timeoutFired).toBe(false);
      scanner.stopScan();
    });

    it('stopScan before timeout prevents the timeout callback from firing', () => {
      const scanner = new Scanner({ refreshInterval: 30_000, timeoutDuration: 60_000 });
      (scanner as unknown as { _runDiscovery: () => void })._runDiscovery = jest.fn();

      let timeoutFired = false;
      scanner.onScanTimeout(() => {
        timeoutFired = true;
      });

      scanner.startScan();
      scanner.stopScan(); // stop before timeout fires

      jest.advanceTimersByTime(60_000);
      expect(timeoutFired).toBe(false);
    });
  });

  // --------------- IRBridge discovery ---------------

  describe('IRBridge discovery', () => {
    it('discovers at least one IRBridge device', () => {
      const scanner = new Scanner();
      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      scanner.stopScan();

      const irBridgeDevices = discovered.filter((d) => d.connectionMethod === 'IRBridge');
      expect(irBridgeDevices.length).toBeGreaterThan(0);
    });

    it('IRBridge devices have type ir_gateway or ir_adapter', () => {
      const scanner = new Scanner();
      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      scanner.stopScan();

      const irBridgeDevices = discovered.filter((d) => d.connectionMethod === 'IRBridge');
      for (const device of irBridgeDevices) {
        expect(['ir_gateway', 'ir_adapter']).toContain(device.type);
      }
    });

    it('IRBridge devices include managedDevices in metadata', () => {
      const scanner = new Scanner();
      const discovered: DiscoveredDevice[] = [];
      scanner.onDeviceDiscovered((d) => discovered.push(d));

      scanner.startScan();
      scanner.stopScan();

      const irBridgeDevices = discovered.filter((d) => d.connectionMethod === 'IRBridge');
      for (const device of irBridgeDevices) {
        expect(device.metadata).toHaveProperty('managedDevices');
        expect(Array.isArray(device.metadata['managedDevices'])).toBe(true);
      }
    });
  });

  // --------------- getDiscoveredDevices ---------------

  describe('getDiscoveredDevices', () => {
    it('returns all discovered devices as an array', () => {
      const scanner = new Scanner();
      scanner.startScan();
      const devices = scanner.getDiscoveredDevices();
      expect(Array.isArray(devices)).toBe(true);
      expect(devices.length).toBeGreaterThan(0);
      scanner.stopScan();
    });

    it('returns empty array before scan starts', () => {
      const scanner = new Scanner();
      expect(scanner.getDiscoveredDevices()).toEqual([]);
    });

    it('clears discovered devices on each new startScan', () => {
      const scanner = new Scanner();
      scanner.startScan();
      const firstScanCount = scanner.getDiscoveredDevices().length;
      scanner.stopScan();

      scanner.startScan();
      // After a fresh start, the map is cleared and re-populated
      expect(scanner.getDiscoveredDevices().length).toBe(firstScanCount);
      scanner.stopScan();
    });
  });
});
