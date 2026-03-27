import { Connector } from '../../modules/connector/Connector';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import type { DiscoveredDevice, ConnectionProfile } from '../../types';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';

// --------------- Helpers ---------------

function makeWiFiDevice(overrides: Partial<DiscoveredDevice> = {}): DiscoveredDevice {
  return {
    id: 'device-wifi-1',
    name: 'Smart Plug Living Room',
    type: 'smart_plug',
    connectionMethod: 'WiFi',
    address: '192.168.1.101',
    metadata: { port: 80 },
    ...overrides,
  };
}

function makeBTDevice(overrides: Partial<DiscoveredDevice> = {}): DiscoveredDevice {
  return {
    id: 'device-bt-1',
    name: 'BLE Thermostat',
    type: 'thermostat',
    connectionMethod: 'BT',
    address: 'AA:BB:CC:DD:EE:01',
    metadata: {},
    ...overrides,
  };
}

function makeIRBridgeDevice(overrides: Partial<DiscoveredDevice> = {}): DiscoveredDevice {
  return {
    id: 'device-ir-1',
    name: 'IR Gateway Living Room',
    type: 'ir_gateway',
    connectionMethod: 'IRBridge',
    address: '192.168.1.200',
    metadata: { port: 8080 },
    ...overrides,
  };
}

// --------------- Tests ---------------

describe('Connector', () => {
  let tmpDir: string;
  let registry: DeviceRegistry;
  let connector: Connector;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'connector-test-'));
    registry = new DeviceRegistry(path.join(tmpDir, 'devices.json'));
    connector = new Connector({ registry, connectionTimeoutMs: 5_000 });
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  // --------------- WiFi Connection ---------------

  describe('WiFi connection', () => {
    it('connects successfully to a WiFi device', async () => {
      const device = makeWiFiDevice();
      const result = await connector.connect(device);

      expect(result.success).toBe(true);
      expect(result.profile).toBeDefined();
      expect(result.profile!.id).toBe(device.id);
      expect(result.profile!.connectionMethod).toBe('WiFi');
      expect(result.profile!.status).toBe('connected');
    });

    it('saves ConnectionProfile to registry on successful WiFi connection', async () => {
      const device = makeWiFiDevice();
      await connector.connect(device);

      const saved = await registry.load(device.id);
      expect(saved).not.toBeNull();
      expect(saved!.id).toBe(device.id);
      expect(saved!.status).toBe('connected');
    });

    it('returns auth failure error for wrong WiFi password', async () => {
      const device = makeWiFiDevice();
      const result = await connector.connect(device, { password: 'wrong_password' });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error!.code).toBe('AUTH_FAILED');
      expect(result.error!.retryable).toBe(true);
      expect(result.error!.message.length).toBeGreaterThan(0);
    });

    it('does NOT save profile to registry on failed WiFi connection', async () => {
      const device = makeWiFiDevice();
      await connector.connect(device, { password: 'wrong_password' });

      const saved = await registry.load(device.id);
      expect(saved).toBeNull();
    });
  });

  // --------------- Bluetooth Connection ---------------

  describe('Bluetooth connection', () => {
    it('connects successfully to a BT device', async () => {
      const device = makeBTDevice();
      const result = await connector.connect(device);

      expect(result.success).toBe(true);
      expect(result.profile).toBeDefined();
      expect(result.profile!.connectionMethod).toBe('BT');
      expect(result.profile!.status).toBe('connected');
      expect(result.profile!.macAddress).toBe(device.address);
    });

    it('returns BT pairing failure for wrong pairing code', async () => {
      const device = makeBTDevice();
      const result = await connector.connect(device, { pairingCode: 'wrong_code' });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error!.code).toBe('BT_PAIRING_FAILED');
      expect(result.error!.retryable).toBe(true);
      expect(result.error!.message.length).toBeGreaterThan(0);
    });

    it('saves ConnectionProfile to registry on successful BT connection', async () => {
      const device = makeBTDevice();
      await connector.connect(device);

      const saved = await registry.load(device.id);
      expect(saved).not.toBeNull();
      expect(saved!.connectionMethod).toBe('BT');
    });
  });

  // --------------- IRBridge Connection ---------------

  describe('IRBridge connection', () => {
    it('connects successfully to an IRBridge device', async () => {
      const device = makeIRBridgeDevice();
      const result = await connector.connect(device);

      expect(result.success).toBe(true);
      expect(result.profile).toBeDefined();
      expect(result.profile!.connectionMethod).toBe('IRBridge');
      expect(result.profile!.status).toBe('connected');
      expect(result.profile!.port).toBe(8080);
    });

    it('saves IRBridge ConnectionProfile to registry', async () => {
      const device = makeIRBridgeDevice();
      await connector.connect(device);

      const saved = await registry.load(device.id);
      expect(saved).not.toBeNull();
      expect(saved!.connectionMethod).toBe('IRBridge');
    });
  });

  // --------------- Connection Timeout ---------------

  describe('connection timeout', () => {
    it('returns TIMEOUT error when connection exceeds timeout', async () => {
      const device = makeWiFiDevice();
      const fastTimeoutConnector = new Connector({ registry, connectionTimeoutMs: 1 });

      // Make _doConnect hang indefinitely
      (fastTimeoutConnector as unknown as { _doConnect: () => Promise<never> })._doConnect = () =>
        new Promise(() => { /* never resolves */ });

      const result = await fastTimeoutConnector.connect(device);

      expect(result.success).toBe(false);
      expect(result.error!.code).toBe('TIMEOUT');
      expect(result.error!.retryable).toBe(true);
      expect(result.error!.message).toContain('timed out');
    });

    it('does NOT save profile to registry on timeout', async () => {
      const device = makeWiFiDevice();
      const fastTimeoutConnector = new Connector({ registry, connectionTimeoutMs: 1 });

      (fastTimeoutConnector as unknown as { _doConnect: () => Promise<never> })._doConnect = () =>
        new Promise(() => { /* never resolves */ });

      await fastTimeoutConnector.connect(device);

      const saved = await registry.load(device.id);
      expect(saved).toBeNull();
    });
  });

  // --------------- Credentials Callback ---------------

  describe('onCredentialsRequired callback', () => {
    it('invokes credentials callback when no credentials provided for WiFi', async () => {
      const device = makeWiFiDevice();
      let callbackInvoked = false;

      connector.onCredentialsRequired(async (_dev) => {
        callbackInvoked = true;
        return { password: 'correct_password' };
      });

      const result = await connector.connect(device);

      expect(callbackInvoked).toBe(true);
      expect(result.success).toBe(true);
    });

    it('returns CREDENTIALS_CANCELLED when callback throws', async () => {
      const device = makeWiFiDevice();

      connector.onCredentialsRequired(async () => {
        throw new Error('User cancelled');
      });

      const result = await connector.connect(device);

      expect(result.success).toBe(false);
      expect(result.error!.code).toBe('CREDENTIALS_CANCELLED');
      expect(result.error!.retryable).toBe(true);
    });
  });

  // --------------- Disconnect ---------------

  describe('disconnect', () => {
    it('removes device from active connections on disconnect', async () => {
      const device = makeWiFiDevice();
      await connector.connect(device);

      expect(connector.getActiveConnections()).toContain(device.id);

      await connector.disconnect(device.id);

      expect(connector.getActiveConnections()).not.toContain(device.id);
    });

    it('updates registry status to disconnected on disconnect', async () => {
      const device = makeWiFiDevice();
      await connector.connect(device);
      await connector.disconnect(device.id);

      const profile = await registry.load(device.id);
      expect(profile!.status).toBe('disconnected');
    });

    it('disconnect on unknown deviceId is a no-op', async () => {
      await expect(connector.disconnect('non-existent-id')).resolves.toBeUndefined();
    });
  });

  // --------------- getActiveConnections ---------------

  describe('getActiveConnections', () => {
    it('returns empty array when no connections are active', () => {
      expect(connector.getActiveConnections()).toEqual([]);
    });

    it('returns connected device IDs', async () => {
      const device1 = makeWiFiDevice({ id: 'dev-1' });
      const device2 = makeBTDevice({ id: 'dev-2' });

      await connector.connect(device1);
      await connector.connect(device2);

      const active = connector.getActiveConnections();
      expect(active).toContain('dev-1');
      expect(active).toContain('dev-2');
    });

    it('does not include failed connections', async () => {
      const device = makeWiFiDevice();
      await connector.connect(device, { password: 'wrong_password' });

      expect(connector.getActiveConnections()).not.toContain(device.id);
    });
  });

  // --------------- Error structure ---------------

  describe('error structure', () => {
    it('all failure results have code, message, and retryable fields', async () => {
      const scenarios: Array<{ device: DiscoveredDevice; credentials?: { password?: string; pairingCode?: string } }> = [
        { device: makeWiFiDevice(), credentials: { password: 'wrong_password' } },
        { device: makeBTDevice(), credentials: { pairingCode: 'wrong_code' } },
      ];

      for (const { device, credentials } of scenarios) {
        const result = await connector.connect(device, credentials);
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
        expect(typeof result.error!.code).toBe('string');
        expect(result.error!.code.length).toBeGreaterThan(0);
        expect(typeof result.error!.message).toBe('string');
        expect(result.error!.message.trim().length).toBeGreaterThan(0);
        expect(typeof result.error!.retryable).toBe('boolean');
      }
    });
  });
});
