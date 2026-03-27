/**
 * Integration tests for core module wiring.
 *
 * Tests the following end-to-end flows:
 *  1. Scanner discovers device → Connector connects → DeviceRegistry stores
 *  2. Configurator export → import → verify round-trip
 *  3. IRController sends command → returns result
 *  4. HealthMonitor detects offline → DeviceRegistry updates status
 *  5. DeviceRegistry delete → Connector disconnect → HealthMonitor stop monitoring
 */

import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { Scanner } from '../../modules/scanner/Scanner';
import { Connector } from '../../modules/connector/Connector';
import { Configurator } from '../../modules/configurator/Configurator';
import { IRController } from '../../modules/ircontroller/IRController';
import { HealthMonitor } from '../../modules/healthmonitor/HealthMonitor';
import type { DiscoveredDevice, DeviceConfig, IRCommand, IRDevice } from '../../types';

// --------------- Helpers ---------------

function makeTempRegistryPath(): string {
  return path.join(os.tmpdir(), `registry-integration-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
}

async function cleanupFile(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch {
    // ignore
  }
}

// --------------- Flow 1: Scanner → Connector → DeviceRegistry ---------------

describe('Flow 1: Scanner → Connector → DeviceRegistry', () => {
  let registryPath: string;
  let registry: DeviceRegistry;
  let connector: Connector;

  beforeEach(() => {
    registryPath = makeTempRegistryPath();
    registry = new DeviceRegistry(registryPath);
    connector = new Connector({ registry });
  });

  afterEach(async () => {
    await cleanupFile(registryPath);
  });

  it('should store a ConnectionProfile in registry after successful connection', async () => {
    const scanner = new Scanner({ refreshInterval: 60_000, timeoutDuration: 120_000 });

    // Collect discovered devices
    const discovered: DiscoveredDevice[] = [];
    scanner.onDeviceDiscovered((device) => discovered.push(device));

    scanner.startScan();
    // Give the synchronous stub discovery a tick to run
    await new Promise((r) => setTimeout(r, 10));
    scanner.stopScan();

    expect(discovered.length).toBeGreaterThan(0);

    // Connect the first discovered device
    const device = discovered[0];
    const result = await connector.connect(device);

    expect(result.success).toBe(true);
    expect(result.profile).toBeDefined();
    expect(result.profile!.id).toBe(device.id);

    // Verify it's stored in the registry
    const stored = await registry.load(device.id);
    expect(stored).not.toBeNull();
    expect(stored!.id).toBe(device.id);
    expect(stored!.name).toBe(device.name);
    expect(stored!.status).toBe('connected');
  });

  it('should store multiple discovered devices independently', async () => {
    const scanner = new Scanner({ refreshInterval: 60_000, timeoutDuration: 120_000 });
    const discovered: DiscoveredDevice[] = [];
    scanner.onDeviceDiscovered((device) => discovered.push(device));

    scanner.startScan();
    await new Promise((r) => setTimeout(r, 10));
    scanner.stopScan();

    // Connect all discovered devices
    for (const device of discovered) {
      const result = await connector.connect(device);
      expect(result.success).toBe(true);
    }

    const all = await registry.loadAll();
    expect(all.length).toBe(discovered.length);
  });
});

// --------------- Flow 2: Configurator export → import → verify round-trip ---------------

describe('Flow 2: Configurator export → import → verify round-trip', () => {
  let configurator: Configurator;

  beforeEach(() => {
    configurator = new Configurator();
  });

  it('should export and re-import a config with identical values', async () => {
    const deviceId = 'device-roundtrip-001';
    const config: DeviceConfig = {
      deviceId,
      parameters: [
        { key: 'brightness', value: 80, type: 'number', writable: true },
        { key: 'mode', value: 'auto', type: 'string', writable: true },
        { key: 'enabled', value: true, type: 'boolean', writable: true },
      ],
      version: '1.0',
    };

    // Write initial config
    const writeResult = await configurator.writeConfig(deviceId, config);
    expect(writeResult.success).toBe(true);

    // Export to JSON
    const json = await configurator.exportConfig(deviceId);
    expect(typeof json).toBe('string');

    // Import into a different device ID to verify round-trip
    const importDeviceId = 'device-roundtrip-002';
    const importResult = await configurator.importConfig(importDeviceId, json);
    expect(importResult.success).toBe(true);

    // Read back and compare parameters
    const readBack = await configurator.readConfig(importDeviceId);
    expect(readBack.parameters.length).toBe(config.parameters.length);
    for (const original of config.parameters) {
      const found = readBack.parameters.find((p) => p.key === original.key);
      expect(found).toBeDefined();
      expect(found!.value).toBe(original.value);
      expect(found!.type).toBe(original.type);
    }
  });

  it('should fail import with invalid JSON and preserve original config', async () => {
    const deviceId = 'device-import-fail-001';
    const original: DeviceConfig = {
      deviceId,
      parameters: [{ key: 'level', value: 5, type: 'number', writable: true }],
    };
    await configurator.writeConfig(deviceId, original);

    const importResult = await configurator.importConfig(deviceId, '{ invalid json }');
    expect(importResult.success).toBe(false);

    // Original config must be preserved
    const readBack = await configurator.readConfig(deviceId);
    expect(readBack.parameters[0].key).toBe('level');
    expect(readBack.parameters[0].value).toBe(5);
  });
});

// --------------- Flow 3: IRController sends command → returns result ---------------

describe('Flow 3: IRController → IRBridge → IRDevice command', () => {
  let irController: IRController;

  beforeEach(() => {
    irController = new IRController({ commandTimeoutMs: 3_000 });
  });

  it('should successfully send a command to an online bridge', async () => {
    const bridgeId = 'bridge-001';
    const deviceId = 'ac-001';
    const command: IRCommand = { deviceId, action: 'power', protocol: 'NEC' };

    const result = await irController.sendCommand(bridgeId, deviceId, command);

    expect(result.success).toBe(true);
    expect(result.sentAt).toBeInstanceOf(Date);
  });

  it('should fail immediately when bridge is offline', async () => {
    const bridgeId = 'bridge-offline-001';
    irController.setBridgeOffline(bridgeId);

    const command: IRCommand = { deviceId: 'ac-001', action: 'power' };
    const result = await irController.sendCommand(bridgeId, 'ac-001', command);

    expect(result.success).toBe(false);
    expect(result.error).toContain('offline');
  });

  it('should preserve ControlInterface when bridge is offline', async () => {
    const bridgeId = 'bridge-offline-002';
    const irDevice: IRDevice = {
      id: 'tv-001',
      name: 'Living Room TV',
      category: 'tv',
      bridgeId,
      controlInterface: {
        buttons: [
          { id: 'btn-power', label: 'Power', action: 'power' },
          { id: 'btn-vol-up', label: 'Vol+', action: 'volume_up' },
        ],
      },
    };

    irController.registerDevices(bridgeId, [irDevice]);
    irController.setBridgeOffline(bridgeId);

    const iface = await irController.getControlInterface('tv-001');
    expect(iface.buttons.length).toBe(2);
    expect(iface.buttons[0].action).toBe('power');
  });
});

// --------------- Flow 4: HealthMonitor → DeviceRegistry status update ---------------

describe('Flow 4: HealthMonitor detects offline → DeviceRegistry updates status', () => {
  let registryPath: string;
  let registry: DeviceRegistry;
  let healthMonitor: HealthMonitor;

  beforeEach(() => {
    registryPath = makeTempRegistryPath();
    registry = new DeviceRegistry(registryPath);
    healthMonitor = new HealthMonitor({ checkInterval: 50, offlineThreshold: 100 });
  });

  afterEach(async () => {
    // Stop all monitoring to avoid timer leaks
    for (const id of healthMonitor.getMonitoredDevices()) {
      healthMonitor.stopMonitoring(id);
    }
    await cleanupFile(registryPath);
  });

  it('should update registry status to offline when device stops heartbeating', async () => {
    const deviceId = 'device-hm-001';

    // Save a connected device to registry
    await registry.save({
      id: deviceId,
      name: 'Test Device',
      type: 'smart_plug',
      connectionMethod: 'WiFi',
      address: '192.168.1.50',
      status: 'connected',
      metadata: {},
    });

    // Wire HealthMonitor → DeviceRegistry (same as index.ts)
    const offlineDevices: string[] = [];
    healthMonitor.onDeviceOffline((id) => {
      offlineDevices.push(id);
      registry.updateStatus(id, 'offline').catch(() => {});
    });

    healthMonitor.startMonitoring(deviceId);

    // Wait long enough for the offline threshold to be exceeded
    await new Promise((r) => setTimeout(r, 300));

    healthMonitor.stopMonitoring(deviceId);

    expect(offlineDevices).toContain(deviceId);

    const profile = await registry.load(deviceId);
    expect(profile?.status).toBe('offline');
  });

  it('should not trigger offline callback if heartbeat is recorded', async () => {
    const deviceId = 'device-hm-002';
    const offlineDevices: string[] = [];
    healthMonitor.onDeviceOffline((id) => offlineDevices.push(id));

    healthMonitor.startMonitoring(deviceId);

    // Keep recording heartbeats to prevent offline detection
    const interval = setInterval(() => healthMonitor.recordHeartbeat(deviceId), 30);
    await new Promise((r) => setTimeout(r, 200));
    clearInterval(interval);

    healthMonitor.stopMonitoring(deviceId);

    expect(offlineDevices).not.toContain(deviceId);
  });
});

// --------------- Flow 5: DeviceRegistry delete → Connector disconnect → HealthMonitor stop ---------------

describe('Flow 5: DeviceRegistry delete → Connector disconnect → HealthMonitor stop', () => {
  let registryPath: string;
  let registry: DeviceRegistry;
  let connector: Connector;
  let healthMonitor: HealthMonitor;

  beforeEach(() => {
    registryPath = makeTempRegistryPath();
    registry = new DeviceRegistry(registryPath);
    connector = new Connector({ registry });
    healthMonitor = new HealthMonitor({ checkInterval: 60_000, offlineThreshold: 120_000 });
  });

  afterEach(async () => {
    for (const id of healthMonitor.getMonitoredDevices()) {
      healthMonitor.stopMonitoring(id);
    }
    await cleanupFile(registryPath);
  });

  it('should remove device from registry, disconnect, and stop monitoring on delete', async () => {
    const device: DiscoveredDevice = {
      id: 'device-del-001',
      name: 'Delete Test Device',
      type: 'light',
      connectionMethod: 'WiFi',
      address: '192.168.1.99',
      metadata: {},
    };

    // Connect and start monitoring
    const connectResult = await connector.connect(device);
    expect(connectResult.success).toBe(true);
    healthMonitor.startMonitoring(device.id);

    expect(healthMonitor.getMonitoredDevices()).toContain(device.id);
    expect(connector.getActiveConnections()).toContain(device.id);

    // Simulate the DELETE /api/devices/:id flow (as in devices.ts)
    const removed = await registry.delete(device.id);
    expect(removed).not.toBeNull();

    await connector.disconnect(device.id);
    healthMonitor.stopMonitoring(device.id);

    // Verify all three are cleaned up
    const stored = await registry.load(device.id);
    expect(stored).toBeNull();

    expect(connector.getActiveConnections()).not.toContain(device.id);
    expect(healthMonitor.getMonitoredDevices()).not.toContain(device.id);
  });

  it('should handle delete of non-existent device gracefully', async () => {
    const removed = await registry.delete('non-existent-id');
    expect(removed).toBeNull();

    // disconnect and stopMonitoring on non-existent IDs should not throw
    await expect(connector.disconnect('non-existent-id')).resolves.not.toThrow();
    expect(() => healthMonitor.stopMonitoring('non-existent-id')).not.toThrow();
  });
});
