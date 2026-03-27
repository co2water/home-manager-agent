/**
 * Feature: local-device-manager, Property 17: DeviceNameResolver 精確名稱匹配正確性
 *
 * Validates: Requirements 10.1, 10.7
 *
 * For any device registered in DeviceRegistry, querying with the device's
 * exact name or a registered alias must return matched: true with the correct deviceId.
 */

import * as fc from 'fast-check';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { DeviceNameResolver } from '../../modules/nlu/DeviceNameResolver';
import { ConnectionProfile } from '../../types';

function makeTempPath(suffix: string): string {
  return path.join(os.tmpdir(), `dnr-prop-test-${Date.now()}-${suffix}.json`);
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

// Arbitrary for non-empty device names (printable ASCII + CJK subset)
const deviceNameArb = fc
  .stringOf(
    fc.oneof(
      fc.char().filter((c) => /[a-zA-Z0-9\u4e00-\u9fff ]/.test(c)),
    ),
    { minLength: 1, maxLength: 20 },
  )
  .filter((s) => s.trim().length > 0);

describe('Property 17: DeviceNameResolver 精確名稱匹配正確性', () => {
  it('exact name match always returns matched:true with correct deviceId', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),
        deviceNameArb,
        async (deviceId, deviceName) => {
          const registryPath = makeTempPath('reg');
          const aliasPath = makeTempPath('alias');

          try {
            const registry = new DeviceRegistry(registryPath);
            const resolver = new DeviceNameResolver(registry, aliasPath);

            await registry.save(makeProfile(deviceId, deviceName));

            const result = await resolver.resolve(deviceName);

            return result.matched === true && result.deviceId === deviceId;
          } finally {
            await fs.unlink(registryPath).catch(() => undefined);
            await fs.unlink(aliasPath).catch(() => undefined);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('registered alias match always returns matched:true with correct deviceId', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),
        deviceNameArb,
        deviceNameArb,
        async (deviceId, deviceName, alias) => {
          // Skip if alias equals device name (already covered by exact match test)
          fc.pre(alias.trim().toLowerCase() !== deviceName.trim().toLowerCase());

          const registryPath = makeTempPath('reg2');
          const aliasPath = makeTempPath('alias2');

          try {
            const registry = new DeviceRegistry(registryPath);
            const resolver = new DeviceNameResolver(registry, aliasPath);

            await registry.save(makeProfile(deviceId, deviceName));
            await resolver.registerAlias(deviceId, alias);

            const result = await resolver.resolve(alias);

            return result.matched === true && result.deviceId === deviceId;
          } finally {
            await fs.unlink(registryPath).catch(() => undefined);
            await fs.unlink(aliasPath).catch(() => undefined);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
