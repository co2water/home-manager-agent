/**
 * Feature: local-device-manager, Property 3: 失敗情境必須提供可重試的錯誤資訊
 *
 * Validates: Requirements 2.3, 7.7
 *
 * For any failed connection attempt or IRCommand send failure, the returned error
 * result must include a human-readable failure reason and must be marked as retryable.
 */

import * as fc from 'fast-check';
import { Connector } from '../../modules/connector/Connector';
import type { DiscoveredDevice } from '../../types';

// --------------- Arbitraries ---------------

const connectionMethodArb = fc.constantFrom<DiscoveredDevice['connectionMethod']>(
  'WiFi',
  'BT',
  'IRBridge',
);

const deviceTypeArb = fc.constantFrom<DiscoveredDevice['type']>(
  'smart_plug',
  'light',
  'thermostat',
  'ir_gateway',
  'ir_adapter',
  'unknown',
);

const discoveredDeviceArb = fc.record<DiscoveredDevice>({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 50 }),
  type: deviceTypeArb,
  connectionMethod: connectionMethodArb,
  address: fc.ipV4(),
  metadata: fc.constant({}),
});

describe('Connector — Property 3: failure scenarios must provide retryable error info', () => {
  /**
   * Property: When a connection times out (connectionTimeoutMs set to 1ms),
   * the returned ConnectionResult must have:
   *   - success === false
   *   - error.code is a non-empty string
   *   - error.message is a non-empty human-readable string
   *   - error.retryable === true
   *
   * **Validates: Requirements 2.3, 7.7**
   */
  it('timeout failure always returns retryable error with non-empty message', async () => {
    await fc.assert(
      fc.asyncProperty(discoveredDeviceArb, async (device) => {
        // Use 1ms timeout to force a timeout failure
        const connector = new Connector({ connectionTimeoutMs: 1 });

        // Inject a slow connect by overriding _doConnect to never resolve quickly
        // We rely on the 1ms timeout racing against the real stub (which is synchronous-ish)
        // To guarantee timeout fires, we make _doConnect hang indefinitely
        (connector as unknown as { _doConnect: () => Promise<never> })._doConnect = () =>
          new Promise(() => {
            /* never resolves */
          });

        const result = await connector.connect(device);

        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
        expect(typeof result.error!.code).toBe('string');
        expect(result.error!.code.length).toBeGreaterThan(0);
        expect(typeof result.error!.message).toBe('string');
        expect(result.error!.message.trim().length).toBeGreaterThan(0);
        expect(result.error!.retryable).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property: When WiFi authentication fails (wrong password),
   * the returned error must be retryable with a non-empty message.
   *
   * **Validates: Requirements 2.3**
   */
  it('WiFi auth failure returns retryable error with non-empty message', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record<DiscoveredDevice>({
          id: fc.uuid(),
          name: fc.string({ minLength: 1, maxLength: 50 }),
          type: deviceTypeArb,
          connectionMethod: fc.constant<'WiFi'>('WiFi'),
          address: fc.ipV4(),
          metadata: fc.constant({}),
        }),
        async (device) => {
          const connector = new Connector({ connectionTimeoutMs: 5_000 });
          const result = await connector.connect(device, { password: 'wrong_password' });

          expect(result.success).toBe(false);
          expect(result.error).toBeDefined();
          expect(typeof result.error!.code).toBe('string');
          expect(result.error!.code.length).toBeGreaterThan(0);
          expect(typeof result.error!.message).toBe('string');
          expect(result.error!.message.trim().length).toBeGreaterThan(0);
          expect(result.error!.retryable).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });

  /**
   * Property: When BT pairing fails (wrong pairing code),
   * the returned error must be retryable with a non-empty message.
   *
   * **Validates: Requirements 2.3**
   */
  it('BT pairing failure returns retryable error with non-empty message', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record<DiscoveredDevice>({
          id: fc.uuid(),
          name: fc.string({ minLength: 1, maxLength: 50 }),
          type: deviceTypeArb,
          connectionMethod: fc.constant<'BT'>('BT'),
          address: fc.constant('AA:BB:CC:DD:EE:01'),
          metadata: fc.constant({}),
        }),
        async (device) => {
          const connector = new Connector({ connectionTimeoutMs: 5_000 });
          const result = await connector.connect(device, { pairingCode: 'wrong_code' });

          expect(result.success).toBe(false);
          expect(result.error).toBeDefined();
          expect(typeof result.error!.code).toBe('string');
          expect(result.error!.code.length).toBeGreaterThan(0);
          expect(typeof result.error!.message).toBe('string');
          expect(result.error!.message.trim().length).toBeGreaterThan(0);
          expect(result.error!.retryable).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});
