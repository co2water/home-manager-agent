import type {
  DeviceIntent,
  ExecutionResult,
  CommandHandler,
  ConnectionProfile,
} from '../../types';
import type { DeviceRegistry } from '../../registry/DeviceRegistry';
import type { Connector } from '../connector/Connector';
import type { Configurator } from '../configurator/Configurator';
import type { IRController } from '../ircontroller/IRController';

// --------------- Internal Types ---------------

interface CommandRouterOptions {
  registry: DeviceRegistry;
  connector: Connector;
  configurator: Configurator;
  irController: IRController;
  executionTimeoutMs?: number;
}

// --------------- CommandRouter Class ---------------

/**
 * CommandRouter — unified command routing layer.
 *
 * Receives a DeviceIntent from NLUEngine and routes it to the appropriate
 * execution module (Connector, Configurator, or IRController) based on the
 * action type and target device type.
 *
 * Routing priority:
 *   1. Exact match: actionPattern === intent.action
 *   2. Wildcard: actionPattern === '*'
 *   3. No match: return failure with "不支援的操作類型：XXX"
 */
export class CommandRouter {
  private readonly registry: DeviceRegistry;
  private readonly connector: Connector;
  private readonly configurator: Configurator;
  private readonly irController: IRController;
  private readonly executionTimeoutMs: number;

  /** Map from actionPattern to CommandHandler */
  private readonly handlers: Map<string, CommandHandler> = new Map();

  constructor(options: CommandRouterOptions) {
    this.registry = options.registry;
    this.connector = options.connector;
    this.configurator = options.configurator;
    this.irController = options.irController;
    this.executionTimeoutMs = options.executionTimeoutMs ?? 10_000;

    this._registerDefaultHandlers();
  }

  // --------------- Public API ---------------

  /**
   * Execute a DeviceIntent by routing it to the appropriate handler.
   *
   * Routing order:
   *   1. Exact match on intent.action
   *   2. Wildcard '*' handler
   *   3. No handler found → failure
   *
   * Also validates that the target device exists and is not offline before
   * delegating to the handler.
   */
  async execute(intent: DeviceIntent): Promise<ExecutionResult> {
    // Validate action
    if (!intent.action || intent.action.trim() === '') {
      return {
        success: false,
        message: '不支援的操作類型：（空白）',
        deviceId: intent.targetDeviceId,
      };
    }

    // Find handler: exact match first, then wildcard
    const handler =
      this.handlers.get(intent.action) ?? this.handlers.get('*') ?? null;

    if (!handler) {
      return {
        success: false,
        message: `不支援的操作類型：${intent.action}`,
        deviceId: intent.targetDeviceId,
      };
    }

    // Validate target device exists and is online
    const deviceCheck = await this._validateDevice(intent.targetDeviceId);
    if (!deviceCheck.ok) {
      return {
        success: false,
        message: deviceCheck.message,
        deviceId: intent.targetDeviceId,
      };
    }

    // Execute with timeout
    const timeoutPromise = new Promise<ExecutionResult>((resolve) => {
      setTimeout(() => {
        resolve({
          success: false,
          message: `操作逾時（超過 ${this.executionTimeoutMs / 1000} 秒），請稍後重試`,
          deviceId: intent.targetDeviceId,
        });
      }, this.executionTimeoutMs);
    });

    try {
      return await Promise.race([handler.execute(intent), timeoutPromise]);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        message: `執行失敗：${message}`,
        deviceId: intent.targetDeviceId,
      };
    }
  }

  /**
   * Dynamically register a CommandHandler for a given action pattern.
   * Use '*' as the pattern to register a catch-all handler.
   * Registering a new handler for an existing pattern will overwrite it.
   */
  registerHandler(actionPattern: string, handler: CommandHandler): void {
    this.handlers.set(actionPattern, handler);
  }

  // --------------- Private Helpers ---------------

  /**
   * Validate that the target device exists in the registry and is not offline.
   */
  private async _validateDevice(
    deviceId: string,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    if (!deviceId || deviceId.trim() === '') {
      return { ok: false, message: '目標裝置 ID 不得為空' };
    }

    let profile: ConnectionProfile | null;
    try {
      profile = await this.registry.load(deviceId);
    } catch {
      return { ok: false, message: `無法查詢裝置 "${deviceId}"，請稍後再試` };
    }

    if (!profile) {
      return { ok: false, message: `找不到裝置 "${deviceId}"，請確認裝置已連線` };
    }

    if (profile.status === 'offline' || profile.status === 'disconnected') {
      return {
        ok: false,
        message: `裝置 "${profile.name}" 目前${profile.status === 'offline' ? '離線' : '已斷線'}，請先連線後再試`,
      };
    }

    return { ok: true };
  }

  /**
   * Determine whether a device is an IR device based on its connection method or type.
   */
  private _isIRDevice(profile: ConnectionProfile): boolean {
    return (
      profile.connectionMethod === 'IRBridge' ||
      profile.type === 'ir_gateway' ||
      profile.type === 'ir_adapter'
    );
  }

  /**
   * Register all default CommandHandlers.
   */
  private _registerDefaultHandlers(): void {
    // ---- power_on ----
    this.registerHandler('power_on', {
      canHandle: (intent) => intent.action === 'power_on',
      execute: async (intent) => {
        const profile = await this.registry.load(intent.targetDeviceId);
        if (!profile) {
          return { success: false, message: `找不到裝置 "${intent.targetDeviceId}"`, deviceId: intent.targetDeviceId };
        }

        if (this._isIRDevice(profile)) {
          const result = await this.irController.sendCommand(
            profile.id,
            intent.targetDeviceId,
            { deviceId: intent.targetDeviceId, action: 'power_on' },
          );
          return {
            success: result.success,
            message: result.success ? `已開啟 "${profile.name}"` : (result.error ?? '開啟失敗'),
            deviceId: intent.targetDeviceId,
          };
        }

        // WiFi / BT device — use Configurator to set power state
        const writeResult = await this.configurator.writeConfig(intent.targetDeviceId, {
          deviceId: intent.targetDeviceId,
          parameters: [{ key: 'power', value: true, type: 'boolean', writable: true }],
        });
        return {
          success: writeResult.success,
          message: writeResult.success ? `已開啟 "${profile.name}"` : (writeResult.error ?? '開啟失敗'),
          deviceId: intent.targetDeviceId,
        };
      },
    });

    // ---- power_off ----
    this.registerHandler('power_off', {
      canHandle: (intent) => intent.action === 'power_off',
      execute: async (intent) => {
        const profile = await this.registry.load(intent.targetDeviceId);
        if (!profile) {
          return { success: false, message: `找不到裝置 "${intent.targetDeviceId}"`, deviceId: intent.targetDeviceId };
        }

        if (this._isIRDevice(profile)) {
          const result = await this.irController.sendCommand(
            profile.id,
            intent.targetDeviceId,
            { deviceId: intent.targetDeviceId, action: 'power_off' },
          );
          return {
            success: result.success,
            message: result.success ? `已關閉 "${profile.name}"` : (result.error ?? '關閉失敗'),
            deviceId: intent.targetDeviceId,
          };
        }

        const writeResult = await this.configurator.writeConfig(intent.targetDeviceId, {
          deviceId: intent.targetDeviceId,
          parameters: [{ key: 'power', value: false, type: 'boolean', writable: true }],
        });
        return {
          success: writeResult.success,
          message: writeResult.success ? `已關閉 "${profile.name}"` : (writeResult.error ?? '關閉失敗'),
          deviceId: intent.targetDeviceId,
        };
      },
    });

    // ---- set_temperature ----
    this.registerHandler('set_temperature', {
      canHandle: (intent) => intent.action === 'set_temperature',
      execute: async (intent) => {
        const profile = await this.registry.load(intent.targetDeviceId);
        if (!profile) {
          return { success: false, message: `找不到裝置 "${intent.targetDeviceId}"`, deviceId: intent.targetDeviceId };
        }

        const temperature = intent.parameters['temperature'] ?? intent.parameters['value'];

        if (this._isIRDevice(profile)) {
          const result = await this.irController.sendCommand(
            profile.id,
            intent.targetDeviceId,
            { deviceId: intent.targetDeviceId, action: 'set_temperature', value: temperature as number | string | undefined },
          );
          return {
            success: result.success,
            message: result.success ? `已設定溫度為 ${temperature}` : (result.error ?? '設定溫度失敗'),
            deviceId: intent.targetDeviceId,
          };
        }

        const writeResult = await this.configurator.writeConfig(intent.targetDeviceId, {
          deviceId: intent.targetDeviceId,
          parameters: [{ key: 'temperature', value: temperature as string | number | boolean, type: 'number', writable: true }],
        });
        return {
          success: writeResult.success,
          message: writeResult.success ? `已設定溫度為 ${temperature}` : (writeResult.error ?? '設定溫度失敗'),
          deviceId: intent.targetDeviceId,
        };
      },
    });

    // ---- set_volume ----
    this.registerHandler('set_volume', {
      canHandle: (intent) => intent.action === 'set_volume',
      execute: async (intent) => {
        const profile = await this.registry.load(intent.targetDeviceId);
        if (!profile) {
          return { success: false, message: `找不到裝置 "${intent.targetDeviceId}"`, deviceId: intent.targetDeviceId };
        }

        const volume = intent.parameters['volume'] ?? intent.parameters['value'];

        if (this._isIRDevice(profile)) {
          const result = await this.irController.sendCommand(
            profile.id,
            intent.targetDeviceId,
            { deviceId: intent.targetDeviceId, action: 'set_volume', value: volume as number | string | undefined },
          );
          return {
            success: result.success,
            message: result.success ? `已設定音量為 ${volume}` : (result.error ?? '設定音量失敗'),
            deviceId: intent.targetDeviceId,
          };
        }

        const writeResult = await this.configurator.writeConfig(intent.targetDeviceId, {
          deviceId: intent.targetDeviceId,
          parameters: [{ key: 'volume', value: volume as string | number | boolean, type: 'number', writable: true }],
        });
        return {
          success: writeResult.success,
          message: writeResult.success ? `已設定音量為 ${volume}` : (writeResult.error ?? '設定音量失敗'),
          deviceId: intent.targetDeviceId,
        };
      },
    });

    // ---- set (generic parameter setter) ----
    this.registerHandler('set', {
      canHandle: (intent) => intent.action === 'set',
      execute: async (intent) => {
        const profile = await this.registry.load(intent.targetDeviceId);
        if (!profile) {
          return { success: false, message: `找不到裝置 "${intent.targetDeviceId}"`, deviceId: intent.targetDeviceId };
        }

        const paramKey = Object.keys(intent.parameters)[0] ?? 'value';
        const paramValue = intent.parameters[paramKey];

        if (this._isIRDevice(profile)) {
          const result = await this.irController.sendCommand(
            profile.id,
            intent.targetDeviceId,
            { deviceId: intent.targetDeviceId, action: 'set', value: paramValue as number | string | undefined },
          );
          return {
            success: result.success,
            message: result.success ? `已設定 ${paramKey} 為 ${paramValue}` : (result.error ?? '設定失敗'),
            deviceId: intent.targetDeviceId,
          };
        }

        const writeResult = await this.configurator.writeConfig(intent.targetDeviceId, {
          deviceId: intent.targetDeviceId,
          parameters: [{ key: paramKey, value: paramValue as string | number | boolean, type: 'string', writable: true }],
        });
        return {
          success: writeResult.success,
          message: writeResult.success ? `已設定 ${paramKey} 為 ${paramValue}` : (writeResult.error ?? '設定失敗'),
          deviceId: intent.targetDeviceId,
        };
      },
    });

    // ---- connect ----
    this.registerHandler('connect', {
      canHandle: (intent) => intent.action === 'connect',
      execute: async (intent) => {
        const profile = await this.registry.load(intent.targetDeviceId);
        if (!profile) {
          return { success: false, message: `找不到裝置 "${intent.targetDeviceId}"`, deviceId: intent.targetDeviceId };
        }

        const result = await this.connector.connect({
          id: profile.id,
          name: profile.name,
          type: profile.type,
          connectionMethod: profile.connectionMethod,
          address: profile.address,
          metadata: profile.metadata,
        });
        return {
          success: result.success,
          message: result.success
            ? `已連線至 "${profile.name}"`
            : (result.error?.message ?? '連線失敗'),
          deviceId: intent.targetDeviceId,
        };
      },
    });

    // ---- disconnect ----
    this.registerHandler('disconnect', {
      canHandle: (intent) => intent.action === 'disconnect',
      execute: async (intent) => {
        const profile = await this.registry.load(intent.targetDeviceId);
        const name = profile?.name ?? intent.targetDeviceId;

        try {
          await this.connector.disconnect(intent.targetDeviceId);
          return {
            success: true,
            message: `已中斷 "${name}" 的連線`,
            deviceId: intent.targetDeviceId,
          };
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            success: false,
            message: `中斷連線失敗：${message}`,
            deviceId: intent.targetDeviceId,
          };
        }
      },
    });

    // ---- increase ----
    this.registerHandler('increase', {
      canHandle: (intent) => intent.action === 'increase',
      execute: async (intent) => this._sendIROrConfigAdjust(intent, 'increase'),
    });

    // ---- decrease ----
    this.registerHandler('decrease', {
      canHandle: (intent) => intent.action === 'decrease',
      execute: async (intent) => this._sendIROrConfigAdjust(intent, 'decrease'),
    });

    // ---- brightness_up ----
    this.registerHandler('brightness_up', {
      canHandle: (intent) => intent.action === 'brightness_up',
      execute: async (intent) => this._sendIROrConfigAdjust(intent, 'brightness_up'),
    });

    // ---- brightness_down ----
    this.registerHandler('brightness_down', {
      canHandle: (intent) => intent.action === 'brightness_down',
      execute: async (intent) => this._sendIROrConfigAdjust(intent, 'brightness_down'),
    });
  }

  /**
   * Helper: send an IR command or write a config adjustment for increase/decrease/brightness actions.
   */
  private async _sendIROrConfigAdjust(
    intent: DeviceIntent,
    action: string,
  ): Promise<ExecutionResult> {
    const profile = await this.registry.load(intent.targetDeviceId);
    if (!profile) {
      return { success: false, message: `找不到裝置 "${intent.targetDeviceId}"`, deviceId: intent.targetDeviceId };
    }

    if (this._isIRDevice(profile)) {
      const result = await this.irController.sendCommand(
        profile.id,
        intent.targetDeviceId,
        { deviceId: intent.targetDeviceId, action },
      );
      return {
        success: result.success,
        message: result.success ? `已執行 ${action}` : (result.error ?? `${action} 失敗`),
        deviceId: intent.targetDeviceId,
      };
    }

    // For WiFi/BT devices, write a config adjustment
    const paramKey = action.includes('brightness') ? 'brightness' : 'level';
    const paramValue = action.includes('up') || action === 'increase' ? 'up' : 'down';
    const writeResult = await this.configurator.writeConfig(intent.targetDeviceId, {
      deviceId: intent.targetDeviceId,
      parameters: [{ key: paramKey, value: paramValue, type: 'string', writable: true }],
    });
    return {
      success: writeResult.success,
      message: writeResult.success ? `已執行 ${action}` : (writeResult.error ?? `${action} 失敗`),
      deviceId: intent.targetDeviceId,
    };
  }
}
