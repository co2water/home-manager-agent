import { Configurator } from '../../modules/configurator/Configurator';
import type { DeviceConfig } from '../../types';

// --------------- Helpers ---------------

function makeConfig(deviceId: string, overrides: Partial<DeviceConfig> = {}): DeviceConfig {
  return {
    deviceId,
    parameters: [
      { key: 'brightness', value: 80, type: 'number', label: 'Brightness', writable: true },
      { key: 'enabled', value: true, type: 'boolean', label: 'Enabled', writable: true },
      { key: 'name', value: 'Living Room Light', type: 'string', label: 'Name', writable: false },
    ],
    version: '1.0',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

// --------------- Tests ---------------

describe('Configurator', () => {
  let configurator: Configurator;

  beforeEach(() => {
    configurator = new Configurator();
  });

  // --------------- readConfig ---------------

  describe('readConfig', () => {
    it('returns default empty config for unknown device', async () => {
      const config = await configurator.readConfig('unknown-device');
      expect(config.deviceId).toBe('unknown-device');
      expect(config.parameters).toEqual([]);
    });

    it('returns previously written config', async () => {
      const config = makeConfig('device-1');
      await configurator.writeConfig('device-1', config);

      const read = await configurator.readConfig('device-1');
      expect(read.deviceId).toBe('device-1');
      expect(read.parameters.length).toBe(3);
      expect(read.parameters[0].key).toBe('brightness');
      expect(read.parameters[0].value).toBe(80);
    });
  });

  // --------------- writeConfig ---------------

  describe('writeConfig', () => {
    it('writes config successfully and returns verifiedConfig', async () => {
      const config = makeConfig('device-2');
      const result = await configurator.writeConfig('device-2', config);

      expect(result.success).toBe(true);
      expect(result.verifiedConfig).toBeDefined();
      expect(result.verifiedConfig!.deviceId).toBe('device-2');
    });

    it('performs round-trip verification after write', async () => {
      const config = makeConfig('device-3');
      const result = await configurator.writeConfig('device-3', config);

      expect(result.success).toBe(true);
      expect(result.verifiedConfig!.parameters[0].value).toBe(80);
    });

    it('returns timeout error when write exceeds timeout', async () => {
      const fastConfigurator = new Configurator({ writeTimeoutMs: 1 });

      // Make _doWriteAndVerify hang indefinitely
      (fastConfigurator as unknown as { _doWriteAndVerify: () => Promise<never> })._doWriteAndVerify = () =>
        new Promise(() => { /* never resolves */ });

      const config = makeConfig('device-timeout');
      const result = await fastConfigurator.writeConfig('device-timeout', config);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('timed out');
    });

    it('preserves original config when write times out', async () => {
      const original = makeConfig('device-preserve');
      await configurator.writeConfig('device-preserve', original);

      // Use a 1ms timeout configurator to force timeout failure
      const fastConfigurator = new Configurator({ writeTimeoutMs: 1 });
      await fastConfigurator.writeConfig('device-preserve', original);

      // Make _doWriteAndVerify hang so timeout fires
      (fastConfigurator as unknown as { _doWriteAndVerify: () => Promise<never> })._doWriteAndVerify = () =>
        new Promise(() => { /* never resolves */ });

      const newConfig = makeConfig('device-preserve', { parameters: [] });
      const result = await fastConfigurator.writeConfig('device-preserve', newConfig);

      expect(result.success).toBe(false);
      expect(result.error).toContain('timed out');

      // Original should still be readable from the original configurator
      const readBack = await configurator.readConfig('device-preserve');
      expect(readBack.parameters.length).toBe(3);
    });
  });

  // --------------- exportConfig ---------------

  describe('exportConfig', () => {
    it('exports config as valid JSON string', async () => {
      const config = makeConfig('device-export');
      await configurator.writeConfig('device-export', config);

      const json = await configurator.exportConfig('device-export');
      expect(typeof json).toBe('string');

      const parsed = JSON.parse(json) as DeviceConfig;
      expect(parsed.deviceId).toBe('device-export');
      expect(parsed.parameters.length).toBe(3);
    });

    it('exports pretty-printed JSON (contains newlines)', async () => {
      const config = makeConfig('device-pretty');
      await configurator.writeConfig('device-pretty', config);

      const json = await configurator.exportConfig('device-pretty');
      expect(json).toContain('\n');
    });
  });

  // --------------- importConfig ---------------

  describe('importConfig', () => {
    it('imports valid JSON config successfully', async () => {
      const config = makeConfig('device-import');
      const json = JSON.stringify(config);

      const result = await configurator.importConfig('device-import', json);
      expect(result.success).toBe(true);

      const readBack = await configurator.readConfig('device-import');
      expect(readBack.parameters.length).toBe(3);
    });

    it('returns error for invalid JSON', async () => {
      const result = await configurator.importConfig('device-bad', '{invalid json}');
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error!.length).toBeGreaterThan(0);
    });

    it('returns error for JSON missing required fields', async () => {
      const result = await configurator.importConfig('device-missing', '{"foo": "bar"}');
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('overrides deviceId with route param deviceId', async () => {
      const config = makeConfig('original-id');
      const json = JSON.stringify(config);

      await configurator.importConfig('new-device-id', json);
      const readBack = await configurator.readConfig('new-device-id');
      expect(readBack.deviceId).toBe('new-device-id');
    });
  });

  // --------------- parseConfig ---------------

  describe('parseConfig', () => {
    it('parses valid DeviceConfig JSON', () => {
      const config = makeConfig('device-parse');
      const json = JSON.stringify(config);

      const result = configurator.parseConfig(json);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.deviceId).toBe('device-parse');
        expect(result.value.parameters.length).toBe(3);
      }
    });

    it('returns error for empty string without throwing', () => {
      expect(() => configurator.parseConfig('')).not.toThrow();
      const result = configurator.parseConfig('');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.line).toBeDefined();
        expect(result.error.column).toBeDefined();
      }
    });

    it('returns error with position info for malformed JSON', () => {
      const result = configurator.parseConfig('{bad json}');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message.length).toBeGreaterThan(0);
        const hasPosition =
          result.error.line !== undefined ||
          result.error.column !== undefined ||
          result.error.position !== undefined;
        expect(hasPosition).toBe(true);
      }
    });

    it('returns error for JSON array (not an object)', () => {
      const result = configurator.parseConfig('[1, 2, 3]');
      expect(result.ok).toBe(false);
    });

    it('returns error for JSON missing deviceId', () => {
      const result = configurator.parseConfig('{"parameters": []}');
      expect(result.ok).toBe(false);
    });

    it('returns error for JSON missing parameters', () => {
      const result = configurator.parseConfig('{"deviceId": "abc"}');
      expect(result.ok).toBe(false);
    });

    it('does not throw for any string input', () => {
      const inputs = ['', ' ', 'null', 'undefined', '{}', '[]', 'true', '42', '{{{', '"\\"'];
      for (const input of inputs) {
        expect(() => configurator.parseConfig(input)).not.toThrow();
      }
    });
  });

  // --------------- serializeConfig ---------------

  describe('serializeConfig', () => {
    it('produces valid pretty-printed JSON', () => {
      const config = makeConfig('device-serial');
      const json = configurator.serializeConfig(config);

      expect(typeof json).toBe('string');
      expect(json).toContain('\n');
      expect(json).toContain('  '); // indentation

      const parsed = JSON.parse(json) as DeviceConfig;
      expect(parsed.deviceId).toBe('device-serial');
    });

    it('round-trips through parseConfig', () => {
      const config = makeConfig('device-roundtrip');
      const json = configurator.serializeConfig(config);
      const result = configurator.parseConfig(json);

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.deviceId).toBe(config.deviceId);
        expect(result.value.parameters.length).toBe(config.parameters.length);
      }
    });
  });

  // --------------- batchWriteConfig ---------------

  describe('batchWriteConfig', () => {
    it('returns one result per device ID', async () => {
      const deviceIds = ['dev-a', 'dev-b', 'dev-c'];
      const config = makeConfig('ignored');

      const batchResult = await configurator.batchWriteConfig(deviceIds, config);

      expect(batchResult.results.length).toBe(3);
      const ids = batchResult.results.map((r) => r.deviceId);
      expect(ids).toContain('dev-a');
      expect(ids).toContain('dev-b');
      expect(ids).toContain('dev-c');
    });

    it('returns empty results for empty device list', async () => {
      const batchResult = await configurator.batchWriteConfig([], makeConfig('x'));
      expect(batchResult.results).toEqual([]);
    });

    it('all results have boolean success field', async () => {
      const deviceIds = ['dev-1', 'dev-2'];
      const batchResult = await configurator.batchWriteConfig(deviceIds, makeConfig('x'));

      for (const result of batchResult.results) {
        expect(typeof result.success).toBe('boolean');
      }
    });

    it('writes config to each device independently', async () => {
      const deviceIds = ['batch-dev-1', 'batch-dev-2'];
      const config = makeConfig('ignored', { parameters: [{ key: 'level', value: 50, type: 'number', writable: true }] });

      await configurator.batchWriteConfig(deviceIds, config);

      for (const id of deviceIds) {
        const read = await configurator.readConfig(id);
        expect(read.parameters[0].key).toBe('level');
        expect(read.parameters[0].value).toBe(50);
      }
    });
  });
});
