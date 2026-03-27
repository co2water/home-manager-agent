/**
 * Property-based tests for DeviceRegistry
 *
 * Feature: local-device-manager, Property 2: save 後 load 必須回傳等價物件
 * Feature: local-device-manager, Property 8: delete 後 load 必須回傳 null
 *
 * Validates: Requirements 2.2, 5.1, 5.2, 5.3
 */

import * as fc from 'fast-check';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { ConnectionProfile, DeviceStatus, DeviceType } from '../../types';

function makeTempPath(): string {
  return path.join(
    os.tmpdir(),
    `devices-pbt-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
  );
}

// Arbitraries
const deviceTypeArb: fc.Arbitrary<DeviceType> = fc.constantFrom(
  'smart_plug',
  'light',
  'thermostat',
  'ir_gateway',
  'ir_adapter',
  'unknown'
);

const deviceStatusArb: fc.Arbitrary<DeviceStatus> = fc.constantFrom(
  'connected',
  'disconnected',
  'offline',
  'connecting'
);

const connectionMethodArb = fc.constantFrom('WiFi' as const, 'BT' as const, 'IRBridge' as const);

const connectionProfileArb: fc.Arbitrary<ConnectionProfile> = fc
  .record({
    id: fc.uuid(),
    name: fc.string({ minLength: 1, maxLength: 64 }),
    type: deviceTypeArb,
    connectionMethod: connectionMethodArb,
    address: fc.ipV4(),
    status: deviceStatusArb,
    metadata: fc.constant({}),
  });

describe('DeviceRegistry — Property Tests', () => {
  /**
   * Feature: local-device-manager, Property 2: 連線成功後 ConnectionProfile 必須可從 Registry 查詢
   *
   * For any ConnectionProfile, after save(profile), load(profile.id) must return
   * an object equivalent to the saved profile.
   *
   * Validates: Requirements 2.2, 5.1, 5.2
   */
  it('Property 2: save 後 load 必須回傳等價物件', async () => {
    await fc.assert(
      fc.asyncProperty(connectionProfileArb, async (profile) => {
        const filePath = makeTempPath();
        const registry = new DeviceRegistry(filePath);
        try {
          await registry.save(profile);
          const loaded = await registry.load(profile.id);
          expect(loaded).toEqual(profile);
        } finally {
          await fs.rm(filePath, { force: true });
        }
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: local-device-manager, Property 8: 刪除裝置後 Registry 不再包含該裝置
   *
   * For any ConnectionProfile that exists in the registry, after delete(profile.id),
   * load(profile.id) must return null.
   *
   * Validates: Requirements 5.3
   */
  it('Property 8: delete 後 load 必須回傳 null', async () => {
    await fc.assert(
      fc.asyncProperty(connectionProfileArb, async (profile) => {
        const filePath = makeTempPath();
        const registry = new DeviceRegistry(filePath);
        try {
          await registry.save(profile);
          await registry.delete(profile.id);
          const loaded = await registry.load(profile.id);
          expect(loaded).toBeNull();
        } finally {
          await fs.rm(filePath, { force: true });
        }
      }),
      { numRuns: 100 }
    );
  });
});
