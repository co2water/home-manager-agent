/**
 * Feature: local-device-manager, Property 1: 掃描發現的裝置必須顯示完整資訊（名稱、類型、連線方式）
 *
 * Validates: Requirements 1.1, 1.2, 1.3, 7.1, 7.2
 *
 * For any scan operation (WiFi mDNS, BLE, or IRBridge discovery), every device
 * discovered by the Scanner must include a non-empty name, a valid type, and a
 * valid connectionMethod (WiFi | BT | IRBridge).
 */

import * as fc from 'fast-check';
import { Scanner } from '../../modules/scanner/Scanner';
import type { DiscoveredDevice } from '../../types';

const VALID_CONNECTION_METHODS: DiscoveredDevice['connectionMethod'][] = ['WiFi', 'BT', 'IRBridge'];
const VALID_DEVICE_TYPES: DiscoveredDevice['type'][] = [
  'smart_plug',
  'light',
  'thermostat',
  'ir_gateway',
  'ir_adapter',
  'unknown',
];

describe('Scanner — Property 1: discovered devices must have complete information', () => {
  /**
   * Property: For any Scanner instance (regardless of refresh/timeout config),
   * every device emitted via onDeviceDiscovered must have:
   *   - a non-empty id (string)
   *   - a non-empty name (string)
   *   - a valid DeviceType
   *   - a valid connectionMethod (WiFi | BT | IRBridge)
   *   - a non-empty address (string)
   */
  it('every discovered device has non-empty name, valid type, and valid connectionMethod', () => {
    fc.assert(
      fc.property(
        // Vary refresh and timeout intervals to exercise different Scanner configurations
        fc.integer({ min: 100, max: 5_000 }),
        fc.integer({ min: 200, max: 10_000 }),
        (refreshInterval, timeoutDuration) => {
          const scanner = new Scanner({ refreshInterval, timeoutDuration });
          const discovered: DiscoveredDevice[] = [];

          scanner.onDeviceDiscovered((device) => {
            discovered.push(device);
          });

          scanner.startScan();
          // Stop immediately — the initial discovery run is synchronous in the stub
          scanner.stopScan();

          // Every discovered device must satisfy the completeness property
          for (const device of discovered) {
            // id must be a non-empty string
            expect(typeof device.id).toBe('string');
            expect(device.id.length).toBeGreaterThan(0);

            // name must be a non-empty string
            expect(typeof device.name).toBe('string');
            expect(device.name.trim().length).toBeGreaterThan(0);

            // type must be one of the valid DeviceType values
            expect(VALID_DEVICE_TYPES).toContain(device.type);

            // connectionMethod must be one of WiFi | BT | IRBridge
            expect(VALID_CONNECTION_METHODS).toContain(device.connectionMethod);

            // address must be a non-empty string
            expect(typeof device.address).toBe('string');
            expect(device.address.trim().length).toBeGreaterThan(0);

            // metadata must be an object (not null)
            expect(typeof device.metadata).toBe('object');
            expect(device.metadata).not.toBeNull();
          }

          // At least one device must be discovered per scan (stub always emits devices)
          expect(discovered.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 100 },
    );
  });

  /**
   * Property: IRBridge devices must have connectionMethod === 'IRBridge' and
   * type of 'ir_gateway' or 'ir_adapter'.
   */
  it('IRBridge devices have correct connectionMethod and type', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 5_000 }),
        (refreshInterval) => {
          const scanner = new Scanner({ refreshInterval, timeoutDuration: 10_000 });
          const discovered: DiscoveredDevice[] = [];

          scanner.onDeviceDiscovered((device) => discovered.push(device));
          scanner.startScan();
          scanner.stopScan();

          const irBridgeDevices = discovered.filter(
            (d) => d.connectionMethod === 'IRBridge',
          );

          for (const device of irBridgeDevices) {
            expect(['ir_gateway', 'ir_adapter']).toContain(device.type);
            expect(device.connectionMethod).toBe('IRBridge');
            expect(typeof device.name).toBe('string');
            expect(device.name.trim().length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
