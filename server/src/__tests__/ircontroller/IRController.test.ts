import { IRController } from '../../modules/ircontroller/IRController';
import type { IRCommand, IRDevice } from '../../types';

// --------------- Helpers ---------------

function makeIRCommand(overrides: Partial<IRCommand> = {}): IRCommand {
  return {
    deviceId: 'device-ac-1',
    action: 'power',
    value: 'on',
    protocol: 'NEC',
    ...overrides,
  };
}

function makeIRDevice(overrides: Partial<IRDevice> = {}): IRDevice {
  return {
    id: 'device-ac-1',
    name: 'Living Room AC',
    category: 'air_conditioner',
    bridgeId: 'bridge-1',
    controlInterface: {
      buttons: [
        { id: 'btn-power', label: 'Power', action: 'power' },
        { id: 'btn-temp-up', label: 'Temp +', action: 'temperature_up' },
        { id: 'btn-temp-down', label: 'Temp -', action: 'temperature_down' },
      ],
    },
    protocol: 'NEC',
    ...overrides,
  };
}

// --------------- Tests ---------------

describe('IRController', () => {
  let controller: IRController;

  beforeEach(() => {
    controller = new IRController();
  });

  // --------------- sendCommand — success ---------------

  describe('sendCommand — success', () => {
    it('returns success result with sentAt when bridge is online', async () => {
      const result = await controller.sendCommand('bridge-1', 'device-ac-1', makeIRCommand());

      expect(result.success).toBe(true);
      expect(result.sentAt).toBeInstanceOf(Date);
      expect(result.error).toBeUndefined();
    });

    it('sentAt is a recent timestamp', async () => {
      const before = new Date();
      const result = await controller.sendCommand('bridge-1', 'device-ac-1', makeIRCommand());
      const after = new Date();

      expect(result.success).toBe(true);
      expect(result.sentAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(result.sentAt!.getTime()).toBeLessThanOrEqual(after.getTime());
    });
  });

  // --------------- sendCommand — offline bridge ---------------

  describe('sendCommand — offline bridge', () => {
    it('returns failure immediately when bridge is offline', async () => {
      controller.setBridgeOffline('bridge-1');
      const result = await controller.sendCommand('bridge-1', 'device-ac-1', makeIRCommand());

      expect(result.success).toBe(false);
      expect(result.sentAt).toBeUndefined();
      expect(result.error).toBeDefined();
      expect(result.error!.length).toBeGreaterThan(0);
    });

    it('does not wait for timeout when bridge is offline', async () => {
      // Use a long timeout to verify offline check is immediate
      const slowController = new IRController({ commandTimeoutMs: 10_000 });
      slowController.setBridgeOffline('bridge-1');

      const start = Date.now();
      const result = await slowController.sendCommand('bridge-1', 'device-ac-1', makeIRCommand());
      const elapsed = Date.now() - start;

      expect(result.success).toBe(false);
      // Should complete well under the 10s timeout
      expect(elapsed).toBeLessThan(500);
    });

    it('returns success after bridge comes back online', async () => {
      controller.setBridgeOffline('bridge-1');
      controller.setBridgeOnline('bridge-1');

      const result = await controller.sendCommand('bridge-1', 'device-ac-1', makeIRCommand());
      expect(result.success).toBe(true);
    });
  });

  // --------------- sendCommand — 3-second timeout ---------------

  describe('sendCommand — 3-second timeout', () => {
    it('returns failure with sentAt undefined on timeout', async () => {
      const fastTimeoutController = new IRController({ commandTimeoutMs: 1 });

      // Override _doSendCommand to never resolve
      (fastTimeoutController as unknown as { _doSendCommand: () => Promise<never> })._doSendCommand =
        () => new Promise(() => { /* never resolves */ });

      const result = await fastTimeoutController.sendCommand(
        'bridge-1',
        'device-ac-1',
        makeIRCommand(),
      );

      expect(result.success).toBe(false);
      expect(result.sentAt).toBeUndefined();
      expect(result.error).toBeDefined();
      expect(result.error!.length).toBeGreaterThan(0);
    });

    it('marks bridge as offline after timeout', async () => {
      const fastTimeoutController = new IRController({ commandTimeoutMs: 1 });

      (fastTimeoutController as unknown as { _doSendCommand: () => Promise<never> })._doSendCommand =
        () => new Promise(() => { /* never resolves */ });

      await fastTimeoutController.sendCommand('bridge-1', 'device-ac-1', makeIRCommand());

      expect(fastTimeoutController.isBridgeOffline('bridge-1')).toBe(true);
    });
  });

  // --------------- listIRDevices ---------------

  describe('listIRDevices', () => {
    it('returns empty array when no devices registered for bridge', async () => {
      const devices = await controller.listIRDevices('bridge-unknown');
      expect(devices).toEqual([]);
    });

    it('returns registered devices for a bridge', async () => {
      const device = makeIRDevice();
      controller.registerDevices('bridge-1', [device]);

      const devices = await controller.listIRDevices('bridge-1');
      expect(devices).toHaveLength(1);
      expect(devices[0].id).toBe('device-ac-1');
    });

    it('returns devices even when bridge is offline', async () => {
      const device = makeIRDevice();
      controller.registerDevices('bridge-1', [device]);
      controller.setBridgeOffline('bridge-1');

      const devices = await controller.listIRDevices('bridge-1');
      expect(devices).toHaveLength(1);
    });
  });

  // --------------- getControlInterface ---------------

  describe('getControlInterface', () => {
    it('returns control interface with buttons for a known device', async () => {
      const device = makeIRDevice();
      controller.registerDevices('bridge-1', [device]);

      const iface = await controller.getControlInterface('device-ac-1');
      expect(iface.buttons).toHaveLength(3);
      expect(iface.buttons[0].id).toBe('btn-power');
    });

    it('returns empty interface for unknown device', async () => {
      const iface = await controller.getControlInterface('unknown-device');
      expect(iface.buttons).toEqual([]);
    });

    it('preserves control interface when bridge is offline', async () => {
      const device = makeIRDevice();
      controller.registerDevices('bridge-1', [device]);
      controller.setBridgeOffline('bridge-1');

      const iface = await controller.getControlInterface('device-ac-1');

      // Buttons must NOT be cleared when bridge is offline
      expect(iface.buttons).toHaveLength(3);
      expect(iface.buttons.map((b) => b.id)).toContain('btn-power');
    });

    it('returns same buttons regardless of bridge online/offline state', async () => {
      const device = makeIRDevice();
      controller.registerDevices('bridge-1', [device]);

      const ifaceOnline = await controller.getControlInterface('device-ac-1');

      controller.setBridgeOffline('bridge-1');
      const ifaceOffline = await controller.getControlInterface('device-ac-1');

      expect(ifaceOffline.buttons).toEqual(ifaceOnline.buttons);
    });
  });

  // --------------- setBridgeOffline / setBridgeOnline ---------------

  describe('setBridgeOffline / setBridgeOnline', () => {
    it('isBridgeOffline returns false by default', () => {
      expect(controller.isBridgeOffline('bridge-1')).toBe(false);
    });

    it('isBridgeOffline returns true after setBridgeOffline', () => {
      controller.setBridgeOffline('bridge-1');
      expect(controller.isBridgeOffline('bridge-1')).toBe(true);
    });

    it('isBridgeOffline returns false after setBridgeOnline', () => {
      controller.setBridgeOffline('bridge-1');
      controller.setBridgeOnline('bridge-1');
      expect(controller.isBridgeOffline('bridge-1')).toBe(false);
    });

    it('offline state is per-bridge (independent)', () => {
      controller.setBridgeOffline('bridge-1');
      expect(controller.isBridgeOffline('bridge-2')).toBe(false);
    });
  });
});
