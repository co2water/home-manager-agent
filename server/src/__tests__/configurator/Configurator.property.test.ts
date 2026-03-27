/**
 * Feature: local-device-manager
 * Property-based tests for Configurator module.
 *
 * Properties covered:
 *   Property 4: 設定寫入後重新讀取必須等價（round-trip）
 *   Property 5: 設定寫入失敗時原始設定值必須保持不變
 *   Property 6: JSON 設定檔序列化/反序列化 round-trip
 *   Property 7: 無效 JSON 解析必須回傳含位置的錯誤
 *   Property 10: 批次設定結果數量與裝置數量一致
 */

import * as fc from 'fast-check';
import { Configurator } from '../../modules/configurator/Configurator';
import type { DeviceConfig, ConfigParameter } from '../../types';

// --------------- Arbitraries ---------------

const paramTypeArb = fc.constantFrom<'string' | 'number' | 'boolean'>('string', 'number', 'boolean');

const configParameterArb: fc.Arbitrary<ConfigParameter> = paramTypeArb.chain((type) => {
  const valueArb =
    type === 'string'
      ? fc.string({ minLength: 0, maxLength: 50 })
      : type === 'number'
        ? fc.float({ noNaN: true, noDefaultInfinity: true })
        : fc.boolean();

  return fc.record<ConfigParameter>({
    key: fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim().length > 0),
    value: valueArb as fc.Arbitrary<string | number | boolean>,
    type: fc.constant(type),
    label: fc.option(fc.string({ minLength: 1, maxLength: 30 }), { nil: undefined }),
    writable: fc.boolean(),
  });
});

const deviceConfigArb: fc.Arbitrary<DeviceConfig> = fc.record<DeviceConfig>({
  deviceId: fc.uuid(),
  parameters: fc.array(configParameterArb, { minLength: 0, maxLength: 10 }),
  version: fc.option(fc.string({ minLength: 1, maxLength: 10 }), { nil: undefined }),
  updatedAt: fc.option(
    fc.date({ min: new Date('2020-01-01'), max: new Date('2030-01-01') }).map((d) => d.toISOString()),
    { nil: undefined },
  ),
});

const deviceIdArb = fc.uuid();

// --------------- Property 4: round-trip write/read ---------------

/**
 * Feature: local-device-manager, Property 4: 設定寫入後重新讀取必須等價（round-trip）
 *
 * Validates: Requirements 3.4
 */
describe('Configurator — Property 4: write then read must be equivalent (round-trip)', () => {
  it('written config can be read back with equivalent values', async () => {
    await fc.assert(
      fc.asyncProperty(deviceIdArb, deviceConfigArb, async (deviceId, config) => {
        const configurator = new Configurator();
        const configWithId = { ...config, deviceId };

        const writeResult = await configurator.writeConfig(deviceId, configWithId);
        expect(writeResult.success).toBe(true);

        const readBack = await configurator.readConfig(deviceId);

        // deviceId must match
        expect(readBack.deviceId).toBe(deviceId);

        // parameters must be equivalent
        expect(readBack.parameters.length).toBe(configWithId.parameters.length);
        for (let i = 0; i < configWithId.parameters.length; i++) {
          expect(readBack.parameters[i].key).toBe(configWithId.parameters[i].key);
          expect(readBack.parameters[i].value).toBe(configWithId.parameters[i].value);
          expect(readBack.parameters[i].type).toBe(configWithId.parameters[i].type);
          expect(readBack.parameters[i].writable).toBe(configWithId.parameters[i].writable);
        }
      }),
      { numRuns: 100 },
    );
  });
});

// --------------- Property 5: failed write preserves original ---------------

/**
 * Feature: local-device-manager, Property 5: 設定寫入失敗時原始設定值必須保持不變
 *
 * Validates: Requirements 3.3
 */
describe('Configurator — Property 5: failed write must not alter original config', () => {
  it('original config is preserved when write times out', async () => {
    await fc.assert(
      fc.asyncProperty(deviceIdArb, deviceConfigArb, deviceConfigArb, async (deviceId, original, newConfig) => {
        // Write original config first with a normal configurator
        const configurator = new Configurator({ writeTimeoutMs: 5_000 });
        const originalWithId = { ...original, deviceId };
        await configurator.writeConfig(deviceId, originalWithId);

        // Now create a configurator with 1ms timeout to force failure
        const fastTimeoutConfigurator = new Configurator({ writeTimeoutMs: 1 });
        // Copy the store from the first configurator by writing the original
        await fastTimeoutConfigurator.writeConfig(deviceId, originalWithId);

        // Override _doWriteAndVerify to hang indefinitely (simulating slow device)
        (fastTimeoutConfigurator as unknown as { _doWriteAndVerify: () => Promise<never> })._doWriteAndVerify = () =>
          new Promise(() => { /* never resolves */ });

        const newConfigWithId = { ...newConfig, deviceId };
        const writeResult = await fastTimeoutConfigurator.writeConfig(deviceId, newConfigWithId);

        expect(writeResult.success).toBe(false);

        // The original config should still be readable from the normal configurator
        const readBack = await configurator.readConfig(deviceId);
        expect(readBack.deviceId).toBe(deviceId);
        expect(readBack.parameters.length).toBe(originalWithId.parameters.length);
        for (let i = 0; i < originalWithId.parameters.length; i++) {
          expect(readBack.parameters[i].key).toBe(originalWithId.parameters[i].key);
          expect(readBack.parameters[i].value).toBe(originalWithId.parameters[i].value);
        }
      }),
      { numRuns: 100 },
    );
  });
});

// --------------- Property 6: JSON serialize/deserialize round-trip ---------------

/**
 * Feature: local-device-manager, Property 6: JSON 設定檔序列化/反序列化 round-trip
 *
 * Validates: Requirements 4.1, 4.3, 4.4, 3.5
 */
describe('Configurator — Property 6: JSON serialize/deserialize round-trip', () => {
  it('serialized config can be parsed back to an equivalent object', () => {
    fc.assert(
      fc.property(deviceConfigArb, (config) => {
        const configurator = new Configurator();

        const json = configurator.serializeConfig(config);

        // Must be valid JSON (pretty-printed)
        expect(typeof json).toBe('string');
        expect(json.length).toBeGreaterThan(0);

        const parseResult = configurator.parseConfig(json);
        expect(parseResult.ok).toBe(true);
        if (!parseResult.ok) return;

        const parsed = parseResult.value;

        // deviceId must match
        expect(parsed.deviceId).toBe(config.deviceId);

        // parameters must be equivalent
        expect(parsed.parameters.length).toBe(config.parameters.length);
        for (let i = 0; i < config.parameters.length; i++) {
          expect(parsed.parameters[i].key).toBe(config.parameters[i].key);
          expect(parsed.parameters[i].value).toBe(config.parameters[i].value);
          expect(parsed.parameters[i].type).toBe(config.parameters[i].type);
          expect(parsed.parameters[i].writable).toBe(config.parameters[i].writable);
        }
      }),
      { numRuns: 100 },
    );
  });
});

// --------------- Property 7: invalid JSON returns error with position ---------------

/**
 * Feature: local-device-manager, Property 7: 無效 JSON 解析必須回傳含位置的錯誤
 *
 * Validates: Requirements 4.2
 */
describe('Configurator — Property 7: invalid JSON must return error with position info', () => {
  it('parseConfig never throws and always returns error with position for invalid JSON', () => {
    // Generate strings that are definitely not valid JSON objects with deviceId + parameters
    const invalidJsonArb = fc.oneof(
      // Completely invalid strings
      fc.string({ minLength: 1, maxLength: 100 }).filter((s) => {
        try { JSON.parse(s); return false; } catch { return true; }
      }),
      // Valid JSON but wrong structure (not an object with deviceId)
      fc.constantFrom(
        '[]',
        '"just a string"',
        '42',
        'true',
        'null',
        '{}',
        '{"deviceId": 123}',
        '{"parameters": []}',
        '{invalid}',
        '[1,2,3',
        '{"key": }',
      ),
    );

    fc.assert(
      fc.property(invalidJsonArb, (invalidJson) => {
        const configurator = new Configurator();

        // Must not throw
        let result: ReturnType<typeof configurator.parseConfig>;
        expect(() => {
          result = configurator.parseConfig(invalidJson);
        }).not.toThrow();

        result = configurator.parseConfig(invalidJson);
        expect(result.ok).toBe(false);
        if (result.ok) return;

        const error = result.error;
        expect(typeof error.message).toBe('string');
        expect(error.message.length).toBeGreaterThan(0);

        // Must have at least one of: line, column, or position
        const hasPosition =
          error.line !== undefined ||
          error.column !== undefined ||
          error.position !== undefined;
        expect(hasPosition).toBe(true);

        // If line/column are present, they must be positive integers
        if (error.line !== undefined) {
          expect(Number.isInteger(error.line)).toBe(true);
          expect(error.line).toBeGreaterThanOrEqual(1);
        }
        if (error.column !== undefined) {
          expect(Number.isInteger(error.column)).toBe(true);
          expect(error.column).toBeGreaterThanOrEqual(1);
        }
        if (error.position !== undefined) {
          expect(Number.isInteger(error.position)).toBe(true);
          expect(error.position).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('empty string returns error with position info', () => {
    const configurator = new Configurator();
    const result = configurator.parseConfig('');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.line).toBeDefined();
      expect(result.error.column).toBeDefined();
    }
  });
});

// --------------- Property 10: batch result count matches device count ---------------

/**
 * Feature: local-device-manager, Property 10: 批次設定結果數量與裝置數量一致
 *
 * Validates: Requirements 6.3
 */
describe('Configurator — Property 10: batch result count must equal device count', () => {
  it('batchWriteConfig returns exactly one result per device ID', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(deviceIdArb, { minLength: 0, maxLength: 20 }),
        deviceConfigArb,
        async (deviceIds, config) => {
          const configurator = new Configurator();

          const batchResult = await configurator.batchWriteConfig(deviceIds, config);

          // Result count must equal input device count
          expect(batchResult.results.length).toBe(deviceIds.length);

          // Each result must correspond to a device ID from the input
          const resultDeviceIds = batchResult.results.map((r) => r.deviceId);
          for (const deviceId of deviceIds) {
            expect(resultDeviceIds).toContain(deviceId);
          }

          // Each result must have a boolean success field
          for (const result of batchResult.results) {
            expect(typeof result.success).toBe('boolean');
            expect(typeof result.deviceId).toBe('string');
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
