/**
 * NLUEngine Unit Tests — 12.10
 * Tests: IntentParser, DeviceNameResolver, ConversationContextManager,
 *        NLUProvider switching, NLUEngine integration, edge cases
 */

import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { DeviceNameResolver } from '../../modules/nlu/DeviceNameResolver';
import { IntentParser } from '../../modules/nlu/IntentParser';
import { ConversationContextManager } from '../../modules/nlu/ConversationContextManager';
import { NLUEngine } from '../../modules/nlu/NLUEngine';
import { RuleBasedNLUProvider } from '../../modules/nlu/providers/RuleBasedNLUProvider';
import { LLMNLUProvider } from '../../modules/nlu/providers/LLMNLUProvider';
import { ConnectionProfile, ConversationTurn } from '../../types';

function makeTempPath(suffix: string): string {
  return path.join(os.tmpdir(), `nlu-unit-${Date.now()}-${suffix}.json`);
}

function makeProfile(id: string, name: string): ConnectionProfile {
  return {
    id,
    name,
    type: 'light',
    connectionMethod: 'WiFi',
    address: '192.168.1.1',
    status: 'connected',
    metadata: {},
  };
}

// ============================================================
// IntentParser
// ============================================================
describe('IntentParser', () => {
  const parser = new IntentParser();

  describe('extractIntent — Chinese', () => {
    it('recognises power_on from 打開', () => {
      const intent = parser.extractIntent('打開客廳冷氣', 'zh');
      expect(intent).not.toBeNull();
      expect(intent!.action).toBe('power_on');
      expect(intent!.sourceLanguage).toBe('zh');
    });

    it('recognises power_off from 關閉', () => {
      const intent = parser.extractIntent('關閉電燈', 'zh');
      expect(intent).not.toBeNull();
      expect(intent!.action).toBe('power_off');
    });

    it('recognises set with temperature parameter', () => {
      const intent = parser.extractIntent('調到26度', 'zh');
      expect(intent).not.toBeNull();
      expect(intent!.action).toBe('set');
      expect(intent!.parameters['temperature']).toBe(26);
    });

    it('recognises brightness_up', () => {
      const intent = parser.extractIntent('調亮一點', 'zh');
      expect(intent).not.toBeNull();
      expect(intent!.action).toBe('brightness_up');
    });
  });

  describe('extractIntent — English', () => {
    it('recognises power_on from turn on', () => {
      const intent = parser.extractIntent('turn on the light', 'en');
      expect(intent).not.toBeNull();
      expect(intent!.action).toBe('power_on');
      expect(intent!.sourceLanguage).toBe('en');
    });

    it('recognises power_off from turn off', () => {
      const intent = parser.extractIntent('turn off AC', 'en');
      expect(intent).not.toBeNull();
      expect(intent!.action).toBe('power_off');
    });

    it('recognises set with temperature', () => {
      const intent = parser.extractIntent('set temperature to 22 degrees', 'en');
      expect(intent).not.toBeNull();
      expect(intent!.action).toBe('set');
      expect(intent!.parameters['temperature']).toBe(22);
    });
  });

  describe('extractIntent — mixed Chinese/English', () => {
    it('handles mixed input like 打開 living room 的 AC', () => {
      const intent = parser.extractIntent('打開 living room 的 AC', 'zh');
      expect(intent).not.toBeNull();
      expect(intent!.action).toBe('power_on');
    });
  });

  describe('edge cases', () => {
    it('returns null for empty string', () => {
      expect(parser.extractIntent('', 'zh')).toBeNull();
    });

    it('returns null for whitespace-only string', () => {
      expect(parser.extractIntent('   ', 'en')).toBeNull();
    });

    it('returns null when no action keyword found', () => {
      expect(parser.extractIntent('hello world', 'en')).toBeNull();
    });
  });

  describe('extractEntities', () => {
    it('extracts device_name entity', () => {
      const entities = parser.extractEntities('打開冷氣');
      const device = entities.find((e) => e.type === 'device_name');
      expect(device).toBeDefined();
    });

    it('extracts action entity', () => {
      const entities = parser.extractEntities('關燈');
      const action = entities.find((e) => e.type === 'action');
      expect(action).toBeDefined();
      expect(action!.value).toBe('power_off');
    });

    it('extracts parameter entity for temperature', () => {
      const entities = parser.extractEntities('調到28度');
      const param = entities.find((e) => e.type === 'parameter');
      expect(param).toBeDefined();
    });

    it('extracts location entity', () => {
      const entities = parser.extractEntities('打開客廳的燈');
      const location = entities.find((e) => e.type === 'location');
      expect(location).toBeDefined();
    });

    it('returns empty array for empty input', () => {
      expect(parser.extractEntities('')).toEqual([]);
    });
  });
});

// ============================================================
// DeviceNameResolver
// ============================================================
describe('DeviceNameResolver', () => {
  let registryPath: string;
  let aliasPath: string;
  let registry: DeviceRegistry;
  let resolver: DeviceNameResolver;

  beforeEach(() => {
    registryPath = makeTempPath('reg');
    aliasPath = makeTempPath('alias');
    registry = new DeviceRegistry(registryPath);
    resolver = new DeviceNameResolver(registry, aliasPath);
  });

  afterEach(async () => {
    await fs.unlink(registryPath).catch(() => undefined);
    await fs.unlink(aliasPath).catch(() => undefined);
  });

  it('exact match returns matched:true with correct deviceId', async () => {
    await registry.save(makeProfile('dev-1', '客廳冷氣'));
    const result = await resolver.resolve('客廳冷氣');
    expect(result.matched).toBe(true);
    expect(result.deviceId).toBe('dev-1');
  });

  it('partial match returns candidates', async () => {
    await registry.save(makeProfile('dev-2', '客廳冷氣'));
    const result = await resolver.resolve('冷氣');
    // Should find a candidate
    expect(result.candidates?.length).toBeGreaterThan(0);
  });

  it('alias match returns matched:true', async () => {
    await registry.save(makeProfile('dev-3', '主臥冷氣'));
    await resolver.registerAlias('dev-3', 'bedroom AC');
    const result = await resolver.resolve('bedroom AC');
    expect(result.matched).toBe(true);
    expect(result.deviceId).toBe('dev-3');
  });

  it('no match returns matched:false with empty candidates', async () => {
    const result = await resolver.resolve('不存在的裝置');
    expect(result.matched).toBe(false);
  });

  it('listAliases returns registered aliases', async () => {
    await registry.save(makeProfile('dev-4', '電視'));
    await resolver.registerAlias('dev-4', 'TV');
    await resolver.registerAlias('dev-4', 'television');
    const aliases = await resolver.listAliases('dev-4');
    expect(aliases).toContain('TV');
    expect(aliases).toContain('television');
  });

  it('empty query returns matched:false', async () => {
    const result = await resolver.resolve('');
    expect(result.matched).toBe(false);
  });
});

// ============================================================
// ConversationContextManager
// ============================================================
describe('ConversationContextManager', () => {
  let manager: ConversationContextManager;

  beforeEach(() => {
    manager = new ConversationContextManager();
  });

  it('getContext creates empty context for new session', () => {
    const ctx = manager.getContext('session-1');
    expect(ctx.sessionId).toBe('session-1');
    expect(ctx.history).toHaveLength(0);
    expect(ctx.maxHistoryLength).toBe(10);
  });

  it('updateContext stores turn and updates lastDeviceId', () => {
    const turn: ConversationTurn = {
      input: '打開冷氣',
      intent: {
        targetDeviceId: 'dev-1',
        targetDeviceName: '冷氣',
        action: 'power_on',
        parameters: {},
        sourceLanguage: 'zh',
        rawInput: '打開冷氣',
        confidence: 0.9,
      },
      timestamp: new Date(),
    };
    manager.updateContext('session-1', turn);
    const ctx = manager.getContext('session-1');
    expect(ctx.lastDeviceId).toBe('dev-1');
    expect(ctx.history).toHaveLength(1);
  });

  it('history is trimmed to maxHistoryLength (10)', () => {
    for (let i = 0; i < 15; i++) {
      manager.updateContext('session-2', {
        input: `turn ${i}`,
        intent: null,
        timestamp: new Date(),
      });
    }
    const ctx = manager.getContext('session-2');
    expect(ctx.history.length).toBeLessThanOrEqual(10);
  });

  it('resetContext clears history and last device', () => {
    manager.updateContext('session-3', {
      input: '打開燈',
      intent: {
        targetDeviceId: 'dev-5',
        targetDeviceName: '燈',
        action: 'power_on',
        parameters: {},
        sourceLanguage: 'zh',
        rawInput: '打開燈',
        confidence: 0.9,
      },
      timestamp: new Date(),
    });
    manager.resetContext('session-3');
    const ctx = manager.getContext('session-3');
    expect(ctx.history).toHaveLength(0);
    expect(ctx.lastDeviceId).toBeUndefined();
  });

  it('resolvePronoun fills targetDeviceId from context', () => {
    manager.updateContext('session-4', {
      input: '打開冷氣',
      intent: {
        targetDeviceId: 'dev-ac',
        targetDeviceName: '冷氣',
        action: 'power_on',
        parameters: {},
        sourceLanguage: 'zh',
        rawInput: '打開冷氣',
        confidence: 0.9,
      },
      timestamp: new Date(),
    });

    const partial = {
      targetDeviceId: '',
      targetDeviceName: '',
      action: 'power_off',
      parameters: {},
      sourceLanguage: 'zh' as const,
      rawInput: '也把那個關掉',
      confidence: 0.7,
    };

    const resolved = manager.resolvePronoun('session-4', partial);
    expect(resolved.targetDeviceId).toBe('dev-ac');
  });
});

// ============================================================
// NLUProvider switching
// ============================================================
describe('NLUProvider', () => {
  it('RuleBasedNLUProvider.getName() returns rule-based', () => {
    const p = new RuleBasedNLUProvider();
    expect(p.getName()).toBe('rule-based');
  });

  it('LLMNLUProvider.getName() returns llm', () => {
    const p = new LLMNLUProvider();
    expect(p.getName()).toBe('llm');
  });

  it('RuleBasedNLUProvider returns unrecognized_intent for empty input', async () => {
    const p = new RuleBasedNLUProvider();
    const result = await p.parse('');
    expect(result.error?.code).toBe('unrecognized_intent');
  });

  it('RuleBasedNLUProvider parses 打開冷氣 correctly', async () => {
    const p = new RuleBasedNLUProvider();
    const result = await p.parse('打開冷氣');
    expect(result.intent?.action).toBe('power_on');
  });

  it('NLUEngine can be constructed with LLMNLUProvider', async () => {
    const registryPath = makeTempPath('reg-llm');
    const aliasPath = makeTempPath('alias-llm');
    try {
      const registry = new DeviceRegistry(registryPath);
      const resolver = new DeviceNameResolver(registry, aliasPath);
      const engine = new NLUEngine(resolver, { provider: new LLMNLUProvider() });
      expect(engine.getSupportedLanguages()).toContain('zh');
    } finally {
      await fs.unlink(registryPath).catch(() => undefined);
      await fs.unlink(aliasPath).catch(() => undefined);
    }
  });
});

// ============================================================
// NLUEngine integration
// ============================================================
describe('NLUEngine', () => {
  let registryPath: string;
  let aliasPath: string;
  let registry: DeviceRegistry;
  let resolver: DeviceNameResolver;
  let engine: NLUEngine;

  beforeEach(() => {
    registryPath = makeTempPath('reg-eng');
    aliasPath = makeTempPath('alias-eng');
    registry = new DeviceRegistry(registryPath);
    resolver = new DeviceNameResolver(registry, aliasPath);
    engine = new NLUEngine(resolver);
  });

  afterEach(async () => {
    await fs.unlink(registryPath).catch(() => undefined);
    await fs.unlink(aliasPath).catch(() => undefined);
  });

  it('getSupportedLanguages returns zh and en', () => {
    expect(engine.getSupportedLanguages()).toEqual(expect.arrayContaining(['zh', 'en']));
  });

  it('parse returns unrecognized_intent for empty input', async () => {
    const result = await engine.parse('');
    expect(result.error?.code).toBe('unrecognized_intent');
    expect(result.intent).toBeNull();
  });

  it('parse returns unrecognized_intent for whitespace input', async () => {
    const result = await engine.parse('   ');
    expect(result.error?.code).toBe('unrecognized_intent');
  });

  it('parse resolves device name when device exists in registry', async () => {
    await registry.save(makeProfile('ac-001', '客廳冷氣'));
    const result = await engine.parse('打開客廳冷氣');
    expect(result.intent?.action).toBe('power_on');
    expect(result.intent?.targetDeviceId).toBe('ac-001');
  });

  it('parse returns missing_parameter for set without value', async () => {
    const result = await engine.parse('設定');
    expect(result.error?.code).toBe('missing_parameter');
  });

  it('parse handles English command turn off AC', async () => {
    await registry.save(makeProfile('ac-002', 'AC'));
    const result = await engine.parse('turn off AC');
    expect(result.intent?.action).toBe('power_off');
  });

  it('resetContext clears session context', async () => {
    await engine.parse('打開冷氣');
    engine.resetContext('default');
    const ctx = engine.getContextManager().getContext('default');
    expect(ctx.history).toHaveLength(0);
  });

  it('parse with context resolves pronoun reference', async () => {
    await registry.save(makeProfile('fan-001', '風扇'));

    // First turn: establish context
    const ctx = engine.getContextManager().getContext('sess-pronoun');
    ctx.lastDeviceId = 'fan-001';
    ctx.lastDeviceName = '風扇';

    const result = await engine.parse('也把那個關掉', ctx);
    // Should resolve pronoun to fan-001
    expect(result.intent?.targetDeviceId).toBe('fan-001');
    expect(result.intent?.action).toBe('power_off');
  });
});
