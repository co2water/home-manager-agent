import { CommandRouter } from '../../modules/commandrouter/CommandRouter';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { Connector } from '../../modules/connector/Connector';
import { Configurator } from '../../modules/configurator/Configurator';
import { IRController } from '../../modules/ircontroller/IRController';
import type { DeviceIntent, ConnectionProfile, CommandHandler } from '../../types';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';

// --------------- Helpers ---------------

function makeTempRegistry(): DeviceRegistry {
  const tmpFile = path.join(os.tmpdir(), `cr-test-${Date.now()}-${Math.random()}.json`);
  return new DeviceRegistry(tmpFile);
}

async function seedDevice(
  registry: DeviceRegistry,
  overrides: Partial<ConnectionProfile> = {},
): Promise<ConnectionProfile> {
  const profile: ConnectionProfile = {
    id: 'device-1',
    name: '客廳冷氣',
    type: 'thermostat',
    connectionMethod: 'WiFi',
    address: '192.168.1.10',
    status: 'connected',
    metadata: {},
    ...overrides,
  };
  await registry.save(profile);
  return profile;
}

function makeIntent(overrides: Partial<DeviceIntent> = {}): DeviceIntent {
  return {
    targetDeviceId: 'device-1',
    targetDeviceName: '客廳冷氣',
    action: 'power_on',
    parameters: {},
    sourceLanguage: 'zh',
    rawInput: '打開客廳冷氣',
    confidence: 0.95,
    ...overrides,
  };
}

function makeRouter(
  registry: DeviceRegistry,
  connector?: Connector,
  configurator?: Configurator,
  irController?: IRController,
  executionTimeoutMs?: number,
): CommandRouter {
  return new CommandRouter({
    registry,
    connector: connector ?? new Connector({ registry }),
    configurator: configurator ?? new Configurator(),
    irController: irController ?? new IRController(),
    executionTimeoutMs,
  });
}

// --------------- Tests ---------------

describe('CommandRouter', () => {
  let registry: DeviceRegistry;
  let router: CommandRouter;

  beforeEach(() => {
    registry = makeTempRegistry();
    router = makeRouter(registry);
  });

  // ---- 13.1: execute routing ----

  describe('execute — routing by action', () => {
    it('routes power_on to Configurator for WiFi device', async () => {
      await seedDevice(registry, { connectionMethod: 'WiFi', type: 'thermostat' });
      const result = await router.execute(makeIntent({ action: 'power_on' }));
      expect(result.success).toBe(true);
      expect(result.deviceId).toBe('device-1');
    });

    it('routes power_off to Configurator for WiFi device', async () => {
      await seedDevice(registry, { connectionMethod: 'WiFi', type: 'thermostat' });
      const result = await router.execute(makeIntent({ action: 'power_off' }));
      expect(result.success).toBe(true);
    });

    it('routes power_on to IRController for IR device', async () => {
      await seedDevice(registry, { connectionMethod: 'IRBridge', type: 'ir_gateway' });
      const irController = new IRController();
      const r = makeRouter(registry, undefined, undefined, irController);
      const result = await r.execute(makeIntent({ action: 'power_on' }));
      expect(result.success).toBe(true);
      expect(result.message).toContain('已開啟');
    });

    it('routes power_off to IRController for IR device', async () => {
      await seedDevice(registry, { connectionMethod: 'IRBridge', type: 'ir_gateway' });
      const result = await router.execute(makeIntent({ action: 'power_off' }));
      expect(result.success).toBe(true);
    });

    it('routes set_temperature to Configurator for WiFi device', async () => {
      await seedDevice(registry);
      const result = await router.execute(
        makeIntent({ action: 'set_temperature', parameters: { temperature: 26 } }),
      );
      expect(result.success).toBe(true);
      expect(result.message).toContain('26');
    });

    it('routes set_temperature to IRController for IR device', async () => {
      await seedDevice(registry, { connectionMethod: 'IRBridge', type: 'ir_gateway' });
      const result = await router.execute(
        makeIntent({ action: 'set_temperature', parameters: { temperature: 24 } }),
      );
      expect(result.success).toBe(true);
    });

    it('routes set_volume to Configurator for WiFi device', async () => {
      await seedDevice(registry);
      const result = await router.execute(
        makeIntent({ action: 'set_volume', parameters: { volume: 50 } }),
      );
      expect(result.success).toBe(true);
    });

    it('routes set (generic) to Configurator for WiFi device', async () => {
      await seedDevice(registry);
      const result = await router.execute(
        makeIntent({ action: 'set', parameters: { brightness: 80 } }),
      );
      expect(result.success).toBe(true);
    });

    it('routes connect to Connector', async () => {
      await seedDevice(registry);
      const result = await router.execute(makeIntent({ action: 'connect' }));
      expect(result.success).toBe(true);
      expect(result.message).toContain('已連線');
    });

    it('routes disconnect to Connector', async () => {
      await seedDevice(registry);
      const result = await router.execute(makeIntent({ action: 'disconnect' }));
      expect(result.success).toBe(true);
      expect(result.message).toContain('已中斷');
    });

    it('routes increase to IRController for IR device', async () => {
      await seedDevice(registry, { connectionMethod: 'IRBridge', type: 'ir_gateway' });
      const result = await router.execute(makeIntent({ action: 'increase' }));
      expect(result.success).toBe(true);
    });

    it('routes decrease to Configurator for WiFi device', async () => {
      await seedDevice(registry);
      const result = await router.execute(makeIntent({ action: 'decrease' }));
      expect(result.success).toBe(true);
    });

    it('routes brightness_up to IRController for IR device', async () => {
      await seedDevice(registry, { connectionMethod: 'IRBridge', type: 'ir_gateway' });
      const result = await router.execute(makeIntent({ action: 'brightness_up' }));
      expect(result.success).toBe(true);
    });

    it('routes brightness_down to Configurator for WiFi device', async () => {
      await seedDevice(registry);
      const result = await router.execute(makeIntent({ action: 'brightness_down' }));
      expect(result.success).toBe(true);
    });
  });

  // ---- 13.1: error handling ----

  describe('execute — error handling', () => {
    it('returns failure when no handler matches the action', async () => {
      await seedDevice(registry);
      const result = await router.execute(makeIntent({ action: 'fly_to_moon' }));
      expect(result.success).toBe(false);
      expect(result.message).toContain('不支援的操作類型');
      expect(result.message).toContain('fly_to_moon');
    });

    it('returns failure when device does not exist in registry', async () => {
      // Do NOT seed any device
      const result = await router.execute(makeIntent({ targetDeviceId: 'ghost-device' }));
      expect(result.success).toBe(false);
      expect(result.message).toContain('ghost-device');
    });

    it('returns failure when device is offline', async () => {
      await seedDevice(registry, { status: 'offline' });
      const result = await router.execute(makeIntent({ action: 'power_on' }));
      expect(result.success).toBe(false);
      expect(result.message).toContain('離線');
    });

    it('returns failure when device is disconnected', async () => {
      await seedDevice(registry, { status: 'disconnected' });
      const result = await router.execute(makeIntent({ action: 'power_on' }));
      expect(result.success).toBe(false);
      expect(result.message).toContain('斷線');
    });

    it('returns failure with retryable message on execution timeout', async () => {
      await seedDevice(registry);

      // Register a handler that never resolves
      const slowHandler: CommandHandler = {
        canHandle: () => true,
        execute: () => new Promise(() => { /* never resolves */ }),
      };
      const fastTimeoutRouter = makeRouter(registry, undefined, undefined, undefined, 50);
      fastTimeoutRouter.registerHandler('power_on', slowHandler);

      const result = await fastTimeoutRouter.execute(makeIntent({ action: 'power_on' }));
      expect(result.success).toBe(false);
      expect(result.message).toContain('逾時');
      expect(result.message).toContain('重試');
    }, 3000);
  });

  // ---- 13.1: empty action edge case ----

  describe('execute — edge cases', () => {
    it('returns failure for empty action string', async () => {
      await seedDevice(registry);
      const result = await router.execute(makeIntent({ action: '' }));
      expect(result.success).toBe(false);
      expect(result.message).toContain('不支援的操作類型');
    });

    it('returns failure for whitespace-only action', async () => {
      await seedDevice(registry);
      const result = await router.execute(makeIntent({ action: '   ' }));
      expect(result.success).toBe(false);
      expect(result.message).toContain('不支援的操作類型');
    });

    it('returns failure for DeviceIntent with missing targetDeviceId', async () => {
      const result = await router.execute(makeIntent({ targetDeviceId: '' }));
      expect(result.success).toBe(false);
    });
  });

  // ---- 13.1: dynamic handler registration ----

  describe('registerHandler — dynamic registration', () => {
    it('registers a custom handler and routes to it', async () => {
      await seedDevice(registry);

      const customHandler: CommandHandler = {
        canHandle: (intent) => intent.action === 'custom_action',
        execute: async (intent) => ({
          success: true,
          message: '自訂指令執行成功',
          deviceId: intent.targetDeviceId,
        }),
      };

      router.registerHandler('custom_action', customHandler);

      const result = await router.execute(makeIntent({ action: 'custom_action' }));
      expect(result.success).toBe(true);
      expect(result.message).toBe('自訂指令執行成功');
    });

    it('overwrites an existing handler when re-registered', async () => {
      await seedDevice(registry);

      const overrideHandler: CommandHandler = {
        canHandle: () => true,
        execute: async (intent) => ({
          success: true,
          message: '覆寫的 power_on 處理器',
          deviceId: intent.targetDeviceId,
        }),
      };

      router.registerHandler('power_on', overrideHandler);

      const result = await router.execute(makeIntent({ action: 'power_on' }));
      expect(result.success).toBe(true);
      expect(result.message).toBe('覆寫的 power_on 處理器');
    });

    it('wildcard handler catches unregistered actions', async () => {
      await seedDevice(registry);

      const wildcardHandler: CommandHandler = {
        canHandle: () => true,
        execute: async (intent) => ({
          success: true,
          message: `通配符處理：${intent.action}`,
          deviceId: intent.targetDeviceId,
        }),
      };

      router.registerHandler('*', wildcardHandler);

      const result = await router.execute(makeIntent({ action: 'unknown_action_xyz' }));
      expect(result.success).toBe(true);
      expect(result.message).toContain('通配符處理');
      expect(result.message).toContain('unknown_action_xyz');
    });

    it('exact match takes priority over wildcard handler', async () => {
      await seedDevice(registry);

      const wildcardHandler: CommandHandler = {
        canHandle: () => true,
        execute: async () => ({
          success: true,
          message: '通配符',
          deviceId: 'device-1',
        }),
      };

      const exactHandler: CommandHandler = {
        canHandle: () => true,
        execute: async () => ({
          success: true,
          message: '精確匹配',
          deviceId: 'device-1',
        }),
      };

      router.registerHandler('*', wildcardHandler);
      router.registerHandler('power_on', exactHandler);

      const result = await router.execute(makeIntent({ action: 'power_on' }));
      expect(result.message).toBe('精確匹配');
    });
  });

  // ---- cleanup ----

  afterEach(async () => {
    // Best-effort cleanup of temp files
    try {
      const filePath = (registry as unknown as { filePath: string }).filePath;
      if (filePath) await fs.unlink(filePath).catch(() => undefined);
    } catch {
      // ignore
    }
  });
});
