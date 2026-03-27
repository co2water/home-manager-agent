/**
 * Feature: local-device-manager
 * Property-based tests for WhatsApp module
 *
 * Property 13: WhatsApp 白名單外的號碼指令必須被忽略
 * Property 16: WhatsApp 白名單 CRUD round-trip
 */

import * as fc from 'fast-check';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import { WhatsAppWhitelistManager } from '../../modules/whatsapp/WhatsAppWhitelistManager';
import { AccessLogStore } from '../../modules/whatsapp/AccessLogStore';
import { WhatsAppChannel } from '../../modules/whatsapp/WhatsAppChannel';
import { WhatsAppMessageHandler } from '../../modules/whatsapp/WhatsAppMessageHandler';
import type { WhatsAppMessage, NLUResult, ExecutionResult } from '../../types';

// --------------- Helpers ---------------

function makeTempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-pbt-'));
  return path.join(dir, name);
}

/** 產生合法國際格式電話號碼 */
const phoneArb = fc
  .tuple(
    fc.constantFrom('+886', '+1', '+44', '+81', '+49'),
    fc.stringMatching(/^[0-9]{8,10}$/),
  )
  .map(([prefix, num]) => `${prefix}${num}`);

/** 產生非空訊息內容 */
const messageBodyArb = fc.string({ minLength: 1, maxLength: 100 });

// --------------- Stub NLUEngine & CommandRouter ---------------

function makeStubNLUEngine(): import('../../modules/nlu/NLUEngine').NLUEngine {
  return {
    parse: async (_input: string): Promise<NLUResult> => ({
      intent: null,
      confidence: 0,
      error: { code: 'unrecognized_intent', message: '無法理解指令' },
    }),
    resetContext: () => undefined,
    getSupportedLanguages: () => ['zh', 'en'],
    getContextManager: () => { throw new Error('not implemented'); },
  } as unknown as import('../../modules/nlu/NLUEngine').NLUEngine;
}

function makeStubCommandRouter(): import('../../modules/commandrouter/CommandRouter').CommandRouter {
  return {
    execute: async (): Promise<ExecutionResult> => ({
      success: true,
      message: 'stub executed',
    }),
    registerHandler: () => undefined,
  } as unknown as import('../../modules/commandrouter/CommandRouter').CommandRouter;
}

// ============================================================
// Property 13: WhatsApp 白名單外的號碼指令必須被忽略
// Validates: Requirements 9.5, 9.6
// ============================================================

describe('Feature: local-device-manager, Property 13: WhatsApp 白名單外的號碼指令必須被忽略', () => {
  test('非白名單號碼的訊息必須被記錄為 blocked，且不轉交 NLUEngine', async () => {
    await fc.assert(
      fc.asyncProperty(
        phoneArb,
        phoneArb,
        messageBodyArb,
        async (whitelistedPhone, blockedPhone, body) => {
          // Ensure the two phones are different
          fc.pre(whitelistedPhone !== blockedPhone);

          const whitelistFile = makeTempFile('whitelist.json');
          const logFile = makeTempFile('access-logs.json');

          const whitelist = new WhatsAppWhitelistManager(whitelistFile);
          const accessLogStore = new AccessLogStore(logFile);
          const channel = new WhatsAppChannel();

          let nluCalled = false;
          const nluEngine = makeStubNLUEngine();
          const originalParse = nluEngine.parse.bind(nluEngine);
          nluEngine.parse = async (input: string) => {
            nluCalled = true;
            return originalParse(input);
          };

          const commandRouter = makeStubCommandRouter();

          // Add only whitelistedPhone to whitelist
          await whitelist.addNumber(whitelistedPhone);

          new WhatsAppMessageHandler({
            channel,
            whitelist,
            accessLogStore,
            nluEngine,
            commandRouter,
          });

          // Simulate message from blockedPhone (not in whitelist)
          const message: WhatsAppMessage = {
            from: blockedPhone,
            body,
            timestamp: new Date(),
            messageId: `msg-${Date.now()}`,
          };
          channel._simulateMessageReceived(message);

          // Allow async processing
          await new Promise((resolve) => setTimeout(resolve, 10));

          // NLUEngine must NOT have been called
          expect(nluCalled).toBe(false);

          // Access log must have a 'blocked' entry for blockedPhone
          const logs = await accessLogStore.query({ phoneNumber: blockedPhone });
          expect(logs.length).toBeGreaterThanOrEqual(1);
          expect(logs.every((l) => l.action === 'blocked')).toBe(true);

          // Cleanup
          channel.dispose();
          try { fs.unlinkSync(whitelistFile); } catch { /* ignore */ }
          try { fs.unlinkSync(logFile); } catch { /* ignore */ }
          try { fs.rmdirSync(path.dirname(whitelistFile)); } catch { /* ignore */ }
          try { fs.rmdirSync(path.dirname(logFile)); } catch { /* ignore */ }
        },
      ),
      { numRuns: 100 },
    );
  });

  test('白名單內號碼的訊息必須被記錄為 allowed，且轉交 NLUEngine', async () => {
    await fc.assert(
      fc.asyncProperty(phoneArb, messageBodyArb, async (phone, body) => {
        const whitelistFile = makeTempFile('whitelist.json');
        const logFile = makeTempFile('access-logs.json');

        const whitelist = new WhatsAppWhitelistManager(whitelistFile);
        const accessLogStore = new AccessLogStore(logFile);
        const channel = new WhatsAppChannel();

        let nluCalled = false;
        const nluEngine = makeStubNLUEngine();
        nluEngine.parse = async (_input: string): Promise<NLUResult> => {
          nluCalled = true;
          return { intent: null, confidence: 0, error: { code: 'unrecognized_intent', message: '無法理解' } };
        };

        const commandRouter = makeStubCommandRouter();

        await whitelist.addNumber(phone);

        new WhatsAppMessageHandler({
          channel,
          whitelist,
          accessLogStore,
          nluEngine,
          commandRouter,
        });

        const message: WhatsAppMessage = {
          from: phone,
          body,
          timestamp: new Date(),
          messageId: `msg-${Date.now()}`,
        };
        channel._simulateMessageReceived(message);

        await new Promise((resolve) => setTimeout(resolve, 10));

        // NLUEngine must have been called
        expect(nluCalled).toBe(true);

        // Access log must have an 'allowed' entry
        const logs = await accessLogStore.query({ phoneNumber: phone });
        expect(logs.length).toBeGreaterThanOrEqual(1);
        expect(logs.some((l) => l.action === 'allowed')).toBe(true);

        // Cleanup
        channel.dispose();
        try { fs.unlinkSync(whitelistFile); } catch { /* ignore */ }
        try { fs.unlinkSync(logFile); } catch { /* ignore */ }
        try { fs.rmdirSync(path.dirname(whitelistFile)); } catch { /* ignore */ }
        try { fs.rmdirSync(path.dirname(logFile)); } catch { /* ignore */ }
      }),
      { numRuns: 100 },
    );
  });
});

// ============================================================
// Property 16: WhatsApp 白名單 CRUD round-trip
// Validates: Requirements 9.8
// ============================================================

describe('Feature: local-device-manager, Property 16: WhatsApp 白名單 CRUD round-trip', () => {
  test('新增後查詢必須回傳 true，移除後查詢必須回傳 false', async () => {
    await fc.assert(
      fc.asyncProperty(phoneArb, async (phone) => {
        const whitelistFile = makeTempFile('whitelist.json');
        const whitelist = new WhatsAppWhitelistManager(whitelistFile);

        // 新增
        await whitelist.addNumber(phone);
        const afterAdd = await whitelist.isWhitelisted(phone);
        expect(afterAdd).toBe(true);

        // 移除
        await whitelist.removeNumber(phone);
        const afterRemove = await whitelist.isWhitelisted(phone);
        expect(afterRemove).toBe(false);

        // Cleanup
        try { fs.unlinkSync(whitelistFile); } catch { /* ignore */ }
        try { fs.rmdirSync(path.dirname(whitelistFile)); } catch { /* ignore */ }
      }),
      { numRuns: 100 },
    );
  });

  test('listNumbers 必須包含所有已新增的號碼', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(phoneArb, { minLength: 1, maxLength: 5 }),
        async (phones) => {
          // Deduplicate
          const uniquePhones = [...new Set(phones)];
          const whitelistFile = makeTempFile('whitelist.json');
          const whitelist = new WhatsAppWhitelistManager(whitelistFile);

          for (const phone of uniquePhones) {
            await whitelist.addNumber(phone);
          }

          const listed = await whitelist.listNumbers();
          for (const phone of uniquePhones) {
            expect(listed).toContain(phone);
          }

          // Cleanup
          try { fs.unlinkSync(whitelistFile); } catch { /* ignore */ }
          try { fs.rmdirSync(path.dirname(whitelistFile)); } catch { /* ignore */ }
        },
      ),
      { numRuns: 100 },
    );
  });

  test('重複新增同一號碼不應產生重複條目', async () => {
    await fc.assert(
      fc.asyncProperty(phoneArb, async (phone) => {
        const whitelistFile = makeTempFile('whitelist.json');
        const whitelist = new WhatsAppWhitelistManager(whitelistFile);

        await whitelist.addNumber(phone);
        await whitelist.addNumber(phone);
        await whitelist.addNumber(phone);

        const listed = await whitelist.listNumbers();
        const count = listed.filter((p) => p === phone).length;
        expect(count).toBe(1);

        // Cleanup
        try { fs.unlinkSync(whitelistFile); } catch { /* ignore */ }
        try { fs.rmdirSync(path.dirname(whitelistFile)); } catch { /* ignore */ }
      }),
      { numRuns: 100 },
    );
  });
});
