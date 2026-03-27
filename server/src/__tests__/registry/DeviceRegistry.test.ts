import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { ConnectionProfile } from '../../types';

function makeTempPath(): string {
  return path.join(os.tmpdir(), `devices-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
}

function makeProfile(overrides: Partial<ConnectionProfile> = {}): ConnectionProfile {
  return {
    id: 'device-1',
    name: 'Test Device',
    type: 'smart_plug',
    connectionMethod: 'WiFi',
    address: '192.168.1.10',
    status: 'disconnected',
    metadata: {},
    ...overrides,
  };
}

describe('DeviceRegistry', () => {
  let filePath: string;
  let registry: DeviceRegistry;

  beforeEach(() => {
    filePath = makeTempPath();
    registry = new DeviceRegistry(filePath);
  });

  afterEach(async () => {
    await fs.rm(filePath, { force: true });
  });

  describe('save / load', () => {
    it('saves a new profile and loads it back', async () => {
      const profile = makeProfile();
      await registry.save(profile);
      const loaded = await registry.load(profile.id);
      expect(loaded).toEqual(profile);
    });

    it('updates an existing profile on save', async () => {
      const profile = makeProfile();
      await registry.save(profile);
      const updated = { ...profile, name: 'Updated Name' };
      await registry.save(updated);
      const loaded = await registry.load(profile.id);
      expect(loaded?.name).toBe('Updated Name');
    });

    it('returns null for a non-existent device', async () => {
      const result = await registry.load('non-existent');
      expect(result).toBeNull();
    });
  });

  describe('loadAll', () => {
    it('returns empty array when file does not exist', async () => {
      const all = await registry.loadAll();
      expect(all).toEqual([]);
    });

    it('returns all saved profiles on app startup', async () => {
      const p1 = makeProfile({ id: 'dev-1', name: 'Device 1' });
      const p2 = makeProfile({ id: 'dev-2', name: 'Device 2' });
      await registry.save(p1);
      await registry.save(p2);

      // Simulate app restart by creating a new registry instance pointing to same file
      const registry2 = new DeviceRegistry(filePath);
      const all = await registry2.loadAll();
      expect(all).toHaveLength(2);
      expect(all.map((p) => p.id)).toEqual(expect.arrayContaining(['dev-1', 'dev-2']));
    });
  });

  describe('delete', () => {
    it('deletes an existing profile and returns it', async () => {
      const profile = makeProfile();
      await registry.save(profile);
      const deleted = await registry.delete(profile.id);
      expect(deleted).toEqual(profile);
      expect(await registry.load(profile.id)).toBeNull();
    });

    it('returns null when deleting a non-existent device', async () => {
      const result = await registry.delete('ghost-device');
      expect(result).toBeNull();
    });

    it('does not affect other profiles when deleting one', async () => {
      const p1 = makeProfile({ id: 'dev-1' });
      const p2 = makeProfile({ id: 'dev-2' });
      await registry.save(p1);
      await registry.save(p2);
      await registry.delete('dev-1');
      expect(await registry.load('dev-2')).toEqual(p2);
    });
  });

  describe('updateStatus', () => {
    it('updates the status of an existing device', async () => {
      const profile = makeProfile({ status: 'disconnected' });
      await registry.save(profile);
      await registry.updateStatus(profile.id, 'connected');
      const loaded = await registry.load(profile.id);
      expect(loaded?.status).toBe('connected');
    });

    it('does nothing when device does not exist', async () => {
      // Should not throw
      await expect(registry.updateStatus('ghost', 'connected')).resolves.toBeUndefined();
    });
  });

  describe('file auto-creation', () => {
    it('creates the data directory and file automatically on first save', async () => {
      const nestedPath = path.join(os.tmpdir(), `nested-${Date.now()}`, 'sub', 'devices.json');
      const reg = new DeviceRegistry(nestedPath);
      const profile = makeProfile();
      await reg.save(profile);
      const stat = await fs.stat(nestedPath);
      expect(stat.isFile()).toBe(true);
      await fs.rm(path.dirname(path.dirname(nestedPath)), { recursive: true, force: true });
    });
  });
});
