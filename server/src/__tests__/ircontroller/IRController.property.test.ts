/**
 * Feature: local-device-manager, Property 11: IRBridge 離線時 IRDevice 控制介面必須保留
 *
 * Validates: Requirements 7.6
 *
 * For any IRBridge, when it is unreachable or times out, the App must preserve
 * the ControlInterface of the corresponding IRDevice — the button list must NOT
 * be removed or cleared.
 */

import * as fc from 'fast-check';
import { IRController } from '../../modules/ircontroller/IRController';
import type { IRDevice, ControlButton } from '../../types';

// --------------- Arbitraries ---------------

const controlButtonArb = fc.record<ControlButton>({
  id: fc.uuid(),
  label: fc.string({ minLength: 1, maxLength: 30 }),
  action: fc.string({ minLength: 1, maxLength: 30 }),
  icon: fc.option(fc.string({ minLength: 1, maxLength: 20 }), { nil: undefined }),
});

const irDeviceArb = (bridgeId: string) =>
  fc.record<IRDevice>({
    id: fc.uuid(),
    name: fc.string({ minLength: 1, maxLength: 50 }),
    category: fc.constantFrom<IRDevice['category']>('air_conditioner', 'tv', 'fan', 'other'),
    bridgeId: fc.constant(bridgeId),
    controlInterface: fc.record({
      buttons: fc.array(controlButtonArb, { minLength: 1, maxLength: 10 }),
    }),
    protocol: fc.option(fc.constantFrom('NEC', 'Sony', 'RC5'), { nil: undefined }),
  });

const bridgeIdArb = fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim().length > 0);

// --------------- Property Tests ---------------

describe('IRController — Property 11: IRBridge 離線時 IRDevice 控制介面必須保留', () => {
  /**
   * Property: For any IRBridge and any set of registered IRDevices,
   * after marking the bridge as offline, getControlInterface must still
   * return the same buttons as when the bridge was online.
   *
   * **Validates: Requirements 7.6**
   */
  it('getControlInterface preserves buttons when bridge is offline', async () => {
    await fc.assert(
      fc.asyncProperty(
        bridgeIdArb,
        fc.array(irDeviceArb('placeholder'), { minLength: 1, maxLength: 5 }),
        async (bridgeId, devicesTemplate) => {
          // Assign the correct bridgeId to all devices
          const devices: IRDevice[] = devicesTemplate.map((d) => ({ ...d, bridgeId }));

          const controller = new IRController();
          controller.registerDevices(bridgeId, devices);

          // Collect control interfaces while bridge is ONLINE
          const onlineInterfaces = await Promise.all(
            devices.map((d) => controller.getControlInterface(d.id)),
          );

          // Mark bridge as offline
          controller.setBridgeOffline(bridgeId);

          // Collect control interfaces while bridge is OFFLINE
          const offlineInterfaces = await Promise.all(
            devices.map((d) => controller.getControlInterface(d.id)),
          );

          // Property: buttons must be identical regardless of bridge status
          for (let i = 0; i < devices.length; i++) {
            const online = onlineInterfaces[i];
            const offline = offlineInterfaces[i];

            // Button list must not be cleared
            expect(offline.buttons.length).toBe(online.buttons.length);
            expect(offline.buttons.length).toBeGreaterThan(0);

            // Each button must be preserved
            for (let j = 0; j < online.buttons.length; j++) {
              expect(offline.buttons[j].id).toBe(online.buttons[j].id);
              expect(offline.buttons[j].action).toBe(online.buttons[j].action);
              expect(offline.buttons[j].label).toBe(online.buttons[j].label);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  /**
   * Property: For any IRBridge, marking it offline does NOT affect
   * the control interfaces of devices on OTHER bridges.
   *
   * **Validates: Requirements 7.6**
   */
  it('offline bridge does not affect control interfaces on other bridges', async () => {
    await fc.assert(
      fc.asyncProperty(
        bridgeIdArb,
        bridgeIdArb,
        fc.array(irDeviceArb('placeholder'), { minLength: 1, maxLength: 3 }),
        fc.array(irDeviceArb('placeholder'), { minLength: 1, maxLength: 3 }),
        async (bridgeId1Raw, bridgeId2Raw, devicesTemplate1, devicesTemplate2) => {
          // Ensure bridge IDs are different
          const bridgeId1 = bridgeId1Raw;
          const bridgeId2 = bridgeId2Raw === bridgeId1Raw ? bridgeId2Raw + '_2' : bridgeId2Raw;

          const devices1: IRDevice[] = devicesTemplate1.map((d) => ({ ...d, bridgeId: bridgeId1 }));
          const devices2: IRDevice[] = devicesTemplate2.map((d) => ({ ...d, bridgeId: bridgeId2 }));

          const controller = new IRController();
          controller.registerDevices(bridgeId1, devices1);
          controller.registerDevices(bridgeId2, devices2);

          // Collect bridge2 interfaces while both bridges are online
          const onlineInterfaces = await Promise.all(
            devices2.map((d) => controller.getControlInterface(d.id)),
          );

          // Mark bridge1 as offline — should NOT affect bridge2 devices
          controller.setBridgeOffline(bridgeId1);

          // Collect bridge2 interfaces after bridge1 goes offline
          const afterOfflineInterfaces = await Promise.all(
            devices2.map((d) => controller.getControlInterface(d.id)),
          );

          // Property: bridge2 device interfaces must be unchanged
          for (let i = 0; i < devices2.length; i++) {
            expect(afterOfflineInterfaces[i].buttons.length).toBe(
              onlineInterfaces[i].buttons.length,
            );
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
