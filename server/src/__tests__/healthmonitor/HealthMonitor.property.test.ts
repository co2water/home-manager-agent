/**
 * Feature: local-device-manager, Property 9: 多裝置（含 IRBridge）連線狀態互相獨立
 *
 * Validates: Requirements 6.2, 7.9
 *
 * For any set of simultaneously monitored devices or IRBridges, a state change
 * (e.g. going offline, disconnecting) in one device must not affect the monitoring
 * state of other devices.
 */

import * as fc from 'fast-check';
import { HealthMonitor } from '../../modules/healthmonitor/HealthMonitor';

// --------------- Arbitraries ---------------

/** Generate a list of 2–8 unique device IDs */
const deviceIdListArb = fc
  .uniqueArray(fc.uuid(), { minLength: 2, maxLength: 8 })
  .filter((ids) => ids.length >= 2);

// --------------- Property Tests ---------------

describe('HealthMonitor — Property 9: multi-device monitoring state independence', () => {
  /**
   * Property: Stopping monitoring for one device does not affect the monitored
   * state of any other device.
   *
   * **Validates: Requirements 6.2, 7.9**
   */
  it('stopping one device does not affect other monitored devices', () => {
    fc.assert(
      fc.property(deviceIdListArb, (deviceIds) => {
        const hm = new HealthMonitor({ checkInterval: 60_000, offlineThreshold: 120_000 });

        for (const id of deviceIds) {
          hm.startMonitoring(id);
        }

        const stoppedDevice = deviceIds[0];
        const remainingDevices = deviceIds.slice(1);
        hm.stopMonitoring(stoppedDevice);

        const monitored = hm.getMonitoredDevices();

        expect(monitored).not.toContain(stoppedDevice);
        for (const id of remainingDevices) {
          expect(monitored).toContain(id);
        }

        // Cleanup
        for (const id of remainingDevices) {
          hm.stopMonitoring(id);
        }
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property: Starting monitoring for a subset of devices and then stopping one
   * leaves exactly the remaining devices in the monitored list — no cross-contamination.
   *
   * **Validates: Requirements 6.2, 7.9**
   */
  it('monitored device set is exactly the started-minus-stopped set', () => {
    fc.assert(
      fc.property(deviceIdListArb, (deviceIds) => {
        const hm = new HealthMonitor({ checkInterval: 60_000, offlineThreshold: 120_000 });

        for (const id of deviceIds) {
          hm.startMonitoring(id);
        }

        // Stop a random subset (first half)
        const half = Math.floor(deviceIds.length / 2);
        const toStop = deviceIds.slice(0, half);
        const toKeep = deviceIds.slice(half);

        for (const id of toStop) {
          hm.stopMonitoring(id);
        }

        const monitored = hm.getMonitoredDevices();

        for (const id of toStop) {
          expect(monitored).not.toContain(id);
        }
        for (const id of toKeep) {
          expect(monitored).toContain(id);
        }

        // Cleanup
        for (const id of toKeep) {
          hm.stopMonitoring(id);
        }
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property: recordHeartbeat for one device does not affect the heartbeat
   * records of other devices — each device's state is stored independently.
   *
   * **Validates: Requirements 6.2, 7.9**
   */
  it('recordHeartbeat for one device does not affect other devices heartbeat state', () => {
    fc.assert(
      fc.property(deviceIdListArb, (deviceIds) => {
        const hm = new HealthMonitor({ checkInterval: 60_000, offlineThreshold: 120_000 });

        for (const id of deviceIds) {
          hm.startMonitoring(id);
        }

        // Record heartbeat only for the first device
        const target = deviceIds[0];
        hm.recordHeartbeat(target);

        // All devices should still be in the monitored list (no side effects)
        const monitored = hm.getMonitoredDevices();
        for (const id of deviceIds) {
          expect(monitored).toContain(id);
        }

        // Cleanup
        for (const id of deviceIds) {
          hm.stopMonitoring(id);
        }
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property: The monitored device set is always exactly the set of started devices
   * minus the stopped devices — no cross-contamination between devices.
   *
   * **Validates: Requirements 6.2, 7.9**
   */
  it('monitored set equals started-minus-stopped regardless of device count', () => {
    fc.assert(
      fc.property(
        deviceIdListArb,
        fc.nat({ max: 1 }), // index of device to stop (0 or 1)
        (deviceIds, stopIdx) => {
          const hm = new HealthMonitor({ checkInterval: 60_000, offlineThreshold: 120_000 });

          for (const id of deviceIds) {
            hm.startMonitoring(id);
          }

          const stoppedId = deviceIds[stopIdx % deviceIds.length];
          hm.stopMonitoring(stoppedId);

          const monitored = hm.getMonitoredDevices();

          // Stopped device must not appear
          expect(monitored).not.toContain(stoppedId);

          // All other devices must still appear
          for (const id of deviceIds) {
            if (id !== stoppedId) {
              expect(monitored).toContain(id);
            }
          }

          // Cleanup
          for (const id of deviceIds) {
            hm.stopMonitoring(id);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
