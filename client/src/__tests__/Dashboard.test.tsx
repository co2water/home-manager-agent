// ============================================================
// Dashboard tests — stats calculation
// ============================================================

import { calcStats } from '../pages/Dashboard';
import type { ConnectionProfile } from '../types';
import fc from 'fast-check';

function makeDevice(id: string, status: ConnectionProfile['status']): ConnectionProfile {
  return {
    id,
    name: `Device ${id}`,
    type: 'smart_plug',
    connectionMethod: 'WiFi',
    address: '192.168.1.1',
    status,
    metadata: {},
  };
}

describe('calcStats', () => {
  it('returns zeros for empty device list', () => {
    expect(calcStats([])).toEqual({ total: 0, online: 0, offline: 0 });
  });

  it('counts all connected devices as online', () => {
    const devices = [
      makeDevice('1', 'connected'),
      makeDevice('2', 'connected'),
    ];
    expect(calcStats(devices)).toEqual({ total: 2, online: 2, offline: 0 });
  });

  it('counts disconnected and offline as offline', () => {
    const devices = [
      makeDevice('1', 'disconnected'),
      makeDevice('2', 'offline'),
    ];
    const stats = calcStats(devices);
    expect(stats.total).toBe(2);
    expect(stats.online).toBe(0);
    expect(stats.offline).toBe(2);
  });

  it('counts connecting as offline (not connected)', () => {
    const devices = [makeDevice('1', 'connecting')];
    const stats = calcStats(devices);
    expect(stats.online).toBe(0);
    expect(stats.offline).toBe(1);
  });

  it('correctly splits mixed statuses', () => {
    const devices = [
      makeDevice('1', 'connected'),
      makeDevice('2', 'disconnected'),
      makeDevice('3', 'offline'),
      makeDevice('4', 'connected'),
    ];
    expect(calcStats(devices)).toEqual({ total: 4, online: 2, offline: 2 });
  });
});

/**
 * **Validates: Requirements 8.2**
 * Feature: local-device-manager, Property 15: Dashboard 裝置統計數據正確性
 */
describe('Property 15: Dashboard stats correctness', () => {
  it('total = online + offline for any device list', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.uuid(),
            name: fc.string({ minLength: 1 }),
            type: fc.constantFrom('smart_plug', 'light', 'thermostat', 'ir_gateway', 'ir_adapter', 'unknown') as fc.Arbitrary<ConnectionProfile['type']>,
            connectionMethod: fc.constantFrom('WiFi', 'BT', 'IRBridge') as fc.Arbitrary<ConnectionProfile['connectionMethod']>,
            address: fc.ipV4(),
            status: fc.constantFrom('connected', 'disconnected', 'offline', 'connecting') as fc.Arbitrary<ConnectionProfile['status']>,
            metadata: fc.constant({}),
          }),
          { maxLength: 20 },
        ),
        (devices) => {
          const { total, online, offline } = calcStats(devices);
          return total === online + offline;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('online count equals number of connected devices', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.uuid(),
            name: fc.string({ minLength: 1 }),
            type: fc.constantFrom('smart_plug', 'light') as fc.Arbitrary<ConnectionProfile['type']>,
            connectionMethod: fc.constant('WiFi') as fc.Arbitrary<ConnectionProfile['connectionMethod']>,
            address: fc.ipV4(),
            status: fc.constantFrom('connected', 'disconnected', 'offline', 'connecting') as fc.Arbitrary<ConnectionProfile['status']>,
            metadata: fc.constant({}),
          }),
          { maxLength: 20 },
        ),
        (devices) => {
          const { online } = calcStats(devices);
          const expectedOnline = devices.filter((d) => d.status === 'connected').length;
          return online === expectedOnline;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('total equals device array length', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.uuid(),
            name: fc.string({ minLength: 1 }),
            type: fc.constant('smart_plug') as fc.Arbitrary<ConnectionProfile['type']>,
            connectionMethod: fc.constant('WiFi') as fc.Arbitrary<ConnectionProfile['connectionMethod']>,
            address: fc.ipV4(),
            status: fc.constantFrom('connected', 'disconnected') as fc.Arbitrary<ConnectionProfile['status']>,
            metadata: fc.constant({}),
          }),
          { maxLength: 20 },
        ),
        (devices) => {
          const { total } = calcStats(devices);
          return total === devices.length;
        },
      ),
      { numRuns: 100 },
    );
  });
});
