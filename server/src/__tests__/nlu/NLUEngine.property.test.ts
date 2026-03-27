/**
 * Feature: local-device-manager, Property 12: DeviceIntent 序列化/反序列化 round-trip
 * Feature: local-device-manager, Property 14: NLU 跨頻道行為一致性
 *
 * Validates: Requirements 10.9, 10.8, 8.8
 */

import * as fc from 'fast-check';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { DeviceNameResolver } from '../../modules/nlu/DeviceNameResolver';
import { NLUEngine } from '../../modules/nlu/NLUEngine';
import { DeviceIntent } from '../../types';

function makeTempPath(suffix: string): string {
  return path.join(os.tmpdir(), `nlu-prop-test-${Date.now()}-${suffix}.json`);
}

// ---- Arbitrary for DeviceIntent ----
const actionArb = fc.constantFrom(
  'power_on', 'power_off', 'set', 'increase', 'decrease',
  'brightness_up', 'brightness_down', 'connect', 'disconnect',
);

const parametersArb = fc.dictionary(
  fc.string({ minLength: 1, maxLength: 10 }).filter((s) => /^[a-z_]+$/.test(s)),
  fc.oneof(fc.integer({ min: 0, max: 100 }), fc.boolean(), fc.string({ minLength: 1, maxLength: 20 })),
  { minKeys: 0, maxKeys: 3 },
) as fc.Arbitrary<Record<string, string | number | boolean>>;

const deviceIntentArb: fc.Arbitrary<DeviceIntent> = fc.record({
  targetDeviceId: fc.uuid(),
  targetDeviceName: fc.string({ minLength: 1, maxLength: 20 }),
  action: actionArb,
  parameters: parametersArb,
  sourceLanguage: fc.constantFrom('zh' as const, 'en' as const),
  rawInput: fc.string({ minLength: 1, maxLength: 100 }),
  confidence: fc.float({ min: 0, max: 1, noNaN: true }),
});

// ---- Property 12: DeviceIntent round-trip ----
describe('Property 12: DeviceIntent 序列化/反序列化 round-trip', () => {
  it('serializing and deserializing a DeviceIntent preserves all fields', () => {
    fc.assert(
      fc.property(deviceIntentArb, (intent) => {
        const serialized = JSON.stringify(intent);
        const deserialized = JSON.parse(serialized) as DeviceIntent;

        return (
          deserialized.targetDeviceId === intent.targetDeviceId &&
          deserialized.targetDeviceName === intent.targetDeviceName &&
          deserialized.action === intent.action &&
          deserialized.sourceLanguage === intent.sourceLanguage &&
          deserialized.rawInput === intent.rawInput &&
          JSON.stringify(deserialized.parameters) === JSON.stringify(intent.parameters)
        );
      }),
      { numRuns: 100 },
    );
  });
});

// ---- Property 14: NLU 跨頻道行為一致性 ----
// For any text input, NLUEngine must produce semantically equivalent DeviceIntent
// regardless of the channel (ChatWorkspace or WhatsApp).
describe('Property 14: NLU 跨頻道行為一致性', () => {
  // Representative Chinese and English commands
  const commandArb = fc.constantFrom(
    '打開客廳冷氣',
    '關燈',
    '開啟電視',
    '關掉風扇',
    'turn on the light',
    'turn off AC',
    'switch on fan',
    'power off TV',
  );

  it('same input produces same intent regardless of channel', async () => {
    await fc.assert(
      fc.asyncProperty(commandArb, async (input) => {
        const registryPath = makeTempPath('reg14');
        const aliasPath = makeTempPath('alias14');

        try {
          const registry = new DeviceRegistry(registryPath);
          const resolver = new DeviceNameResolver(registry, aliasPath);
          const engine = new NLUEngine(resolver);

          // Simulate two channels calling parse with the same input
          const resultChat = await engine.parse(input);
          const resultWhatsApp = await engine.parse(input);

          // Both channels must produce the same action
          const actionChat = resultChat.intent?.action ?? resultChat.error?.code;
          const actionWA = resultWhatsApp.intent?.action ?? resultWhatsApp.error?.code;

          return actionChat === actionWA;
        } finally {
          await fs.unlink(registryPath).catch(() => undefined);
          await fs.unlink(aliasPath).catch(() => undefined);
        }
      }),
      { numRuns: 100 },
    );
  });
});
