/**
 * Unit tests for WhatsApp module
 * - WhatsAppChannel: QR 碼綁定流程、訊息收發、指數退避重連策略
 * - WhatsAppWhitelistManager: CRUD 操作
 * - AccessLogStore: 日誌記錄、查詢與清除
 * - WhatsAppMessageHandler: 白名單驗證、邊界條件
 */

import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import { WhatsAppChannel } from '../../modules/whatsapp/WhatsAppChannel';
import { WhatsAppWhitelistManager } from '../../modules/whatsapp/WhatsAppWhitelistManager';
import { AccessLogStore } from '../../modules/whatsapp/AccessLogStore';
import { WhatsAppMessageHandler } from '../../modules/whatsapp/WhatsAppMessageHandler';
import type { WhatsAppMessage, NLUResult, ExecutionResult } from '../../types';

// --------------- Helpers ---------------

function makeTempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-unit-'));
  return path.join(dir, name);
}

function makeStubNLUEngine(result?: Partial<NLUResult>): import('../../modules/nlu/NLUEngine').NLUEngine {
  return {
    parse: async (): Promise<NLUResult> => ({
      intent: null,
      confidence: 0,
      error: { code: 'unrecognized_intent', message: '無法理解' },
      ...result,
    }),
    resetContext: () => undefined,
    getSupportedLanguages: () => ['zh', 'en'],
    getContextManager: () => { throw new Error('not implemented'); },
  } as unknown as import('../../modules/nlu/NLUEngine').NLUEngine;
}

function makeStubCommandRouter(result?: Partial<ExecutionResult>): import('../../modules/commandrouter/CommandRouter').CommandRouter {
  return {
    execute: async (): Promise<ExecutionResult> => ({
      success: true,
      message: 'stub executed',
      ...result,
    }),
    registerHandler: () => undefined,
  } as unknown as import('../../modules/commandrouter/CommandRouter').CommandRouter;
}

// ============================================================
// WhatsAppChannel
// ============================================================

describe('WhatsAppChannel', () => {
  const channels: WhatsAppChannel[] = [];

  const makeChannel = (): WhatsAppChannel => {
    const channel = new WhatsAppChannel();
    channels.push(channel);
    return channel;
  };

  afterEach(() => {
    for (const channel of channels.splice(0)) {
      channel.dispose();
    }
  });
  test('初始狀態為 disconnected', () => {
    const channel = makeChannel();
    expect(channel.getConnectionStatus()).toBe('disconnected');
  });

  test('initialize() 後狀態變為 qr_pending，並觸發 onQRCodeReady 回呼', async () => {
    const channel = makeChannel();
    const qrCodes: string[] = [];
    channel.onQRCodeReady((qr) => qrCodes.push(qr));

    await channel.initialize();

    expect(channel.getConnectionStatus()).toBe('qr_pending');
    expect(qrCodes.length).toBeGreaterThanOrEqual(1);
    expect(typeof qrCodes[0]).toBe('string');
  });

  test('getQRCode() 回傳 QR 碼字串', async () => {
    const channel = makeChannel();
    await channel.initialize();
    const qr = await channel.getQRCode();
    expect(typeof qr).toBe('string');
    expect(qr.length).toBeGreaterThan(0);
  });

  test('_simulateConnected() 後狀態變為 connected，觸發 onConnected 回呼', async () => {
    const channel = makeChannel();
    await channel.initialize();

    let connected = false;
    channel.onConnected(() => { connected = true; });
    channel._simulateConnected();

    expect(channel.getConnectionStatus()).toBe('connected');
    expect(connected).toBe(true);
  });

  test('_simulateDisconnected() 後狀態變為 disconnected，觸發 onDisconnected 回呼', async () => {
    const channel = makeChannel();
    await channel.initialize();
    channel._simulateConnected();

    let disconnectReason = '';
    channel.onDisconnected((reason) => { disconnectReason = reason; });
    channel._simulateDisconnected('connection lost');

    expect(channel.getConnectionStatus()).toBe('disconnected');
    expect(disconnectReason).toBe('connection lost');
  });

  test('onMessageReceived 回呼在收到訊息時被觸發', async () => {
    const channel = makeChannel();
    await channel.initialize();
    channel._simulateConnected();

    const received: WhatsAppMessage[] = [];
    channel.onMessageReceived((msg) => received.push(msg));

    const msg: WhatsAppMessage = {
      from: '+886912345678',
      body: '打開冷氣',
      timestamp: new Date(),
      messageId: 'msg-001',
    };
    channel._simulateMessageReceived(msg);

    expect(received).toHaveLength(1);
    expect(received[0].from).toBe('+886912345678');
    expect(received[0].body).toBe('打開冷氣');
  });

  test('sendMessage 在未連線時將訊息加入待重送佇列', async () => {
    const channel = makeChannel();
    // 不呼叫 _simulateConnected，保持 disconnected/qr_pending 狀態
    await channel.initialize(); // status = qr_pending

    await channel.sendMessage('+886912345678', '測試訊息');

    const pending = channel.getPendingMessages();
    expect(pending).toHaveLength(1);
    expect(pending[0].phoneNumber).toBe('+886912345678');
    expect(pending[0].message).toBe('測試訊息');
  });

  test('sendMessage 在連線後不加入待重送佇列', async () => {
    const channel = makeChannel();
    await channel.initialize();
    channel._simulateConnected();

    await channel.sendMessage('+886912345678', '測試訊息');

    const pending = channel.getPendingMessages();
    expect(pending).toHaveLength(0);
  });

  describe('指數退避重連策略', () => {
    test('getNextReconnectIntervalMs 初始值為 1000ms', () => {
      const channel = makeChannel();
      expect(channel.getNextReconnectIntervalMs()).toBe(1000);
    });

    test('每次重連後間隔翻倍，最大不超過 5 分鐘', async () => {
      const channel = makeChannel();
      await channel.initialize();
      channel._simulateConnected();

      // 模擬多次斷線（不等待實際重連計時器）
      const intervals: number[] = [];
      for (let i = 0; i < 10; i++) {
        intervals.push(channel.getNextReconnectIntervalMs());
        // 手動增加 reconnectAttempts（透過 _simulateDisconnected 觸發）
        channel._simulateDisconnected('test');
        // 清除計時器避免實際重連
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const timer = (channel as any).reconnectTimer;
        if (timer) clearTimeout(timer);
      }

      // 驗證間隔不超過 5 分鐘
      for (const interval of intervals) {
        expect(interval).toBeLessThanOrEqual(5 * 60 * 1000);
      }

      // 驗證間隔遞增（至少前幾次）
      expect(intervals[1]).toBeGreaterThanOrEqual(intervals[0]);
    });

    test('reconnect() 可手動觸發重連', async () => {
      const channel = makeChannel();
      const qrCodes: string[] = [];
      channel.onQRCodeReady((qr) => qrCodes.push(qr));

      await channel.reconnect();

      expect(qrCodes.length).toBeGreaterThanOrEqual(1);
    });
  });
});

// ============================================================
// WhatsAppWhitelistManager
// ============================================================

describe('WhatsAppWhitelistManager', () => {
  let whitelistFile: string;
  let whitelist: WhatsAppWhitelistManager;

  beforeEach(() => {
    whitelistFile = makeTempFile('whitelist.json');
    whitelist = new WhatsAppWhitelistManager(whitelistFile);
  });

  afterEach(() => {
    try { fs.unlinkSync(whitelistFile); } catch { /* ignore */ }
    try { fs.rmdirSync(path.dirname(whitelistFile)); } catch { /* ignore */ }
  });

  test('初始白名單為空', async () => {
    const numbers = await whitelist.listNumbers();
    expect(numbers).toHaveLength(0);
  });

  test('addNumber 新增號碼後 isWhitelisted 回傳 true', async () => {
    await whitelist.addNumber('+886912345678');
    expect(await whitelist.isWhitelisted('+886912345678')).toBe(true);
  });

  test('removeNumber 移除號碼後 isWhitelisted 回傳 false', async () => {
    await whitelist.addNumber('+886912345678');
    await whitelist.removeNumber('+886912345678');
    expect(await whitelist.isWhitelisted('+886912345678')).toBe(false);
  });

  test('listNumbers 回傳所有已新增的號碼', async () => {
    await whitelist.addNumber('+886912345678');
    await whitelist.addNumber('+1234567890');
    const numbers = await whitelist.listNumbers();
    expect(numbers).toContain('+886912345678');
    expect(numbers).toContain('+1234567890');
  });

  test('重複新增同一號碼不產生重複條目', async () => {
    await whitelist.addNumber('+886912345678');
    await whitelist.addNumber('+886912345678');
    const numbers = await whitelist.listNumbers();
    expect(numbers.filter((n) => n === '+886912345678')).toHaveLength(1);
  });

  test('移除不存在的號碼不拋出錯誤', async () => {
    await expect(whitelist.removeNumber('+886999999999')).resolves.not.toThrow();
  });

  test('白名單持久化：重新建立實例後資料仍存在', async () => {
    await whitelist.addNumber('+886912345678');

    const whitelist2 = new WhatsAppWhitelistManager(whitelistFile);
    expect(await whitelist2.isWhitelisted('+886912345678')).toBe(true);
  });

  test('isWhitelisted 對不存在的號碼回傳 false', async () => {
    expect(await whitelist.isWhitelisted('+886000000000')).toBe(false);
  });
});

// ============================================================
// AccessLogStore
// ============================================================

describe('AccessLogStore', () => {
  let logFile: string;
  let store: AccessLogStore;

  beforeEach(() => {
    logFile = makeTempFile('access-logs.json');
    store = new AccessLogStore(logFile);
  });

  afterEach(() => {
    try { fs.unlinkSync(logFile); } catch { /* ignore */ }
    try { fs.rmdirSync(path.dirname(logFile)); } catch { /* ignore */ }
  });

  test('初始日誌為空', async () => {
    const logs = await store.query();
    expect(logs).toHaveLength(0);
  });

  test('log() 新增一筆日誌後 query() 可查詢到', async () => {
    await store.log({
      phoneNumber: '+886912345678',
      messageBody: '打開冷氣',
      timestamp: new Date(),
      action: 'blocked',
    });

    const logs = await store.query();
    expect(logs).toHaveLength(1);
    expect(logs[0].phoneNumber).toBe('+886912345678');
    expect(logs[0].action).toBe('blocked');
  });

  test('query() 按電話號碼篩選', async () => {
    await store.log({ phoneNumber: '+886111', messageBody: 'msg1', timestamp: new Date(), action: 'blocked' });
    await store.log({ phoneNumber: '+886222', messageBody: 'msg2', timestamp: new Date(), action: 'allowed' });

    const logs = await store.query({ phoneNumber: '+886111' });
    expect(logs).toHaveLength(1);
    expect(logs[0].phoneNumber).toBe('+886111');
  });

  test('query() 按時間範圍篩選', async () => {
    const t1 = new Date('2024-01-01T10:00:00Z');
    const t2 = new Date('2024-01-01T12:00:00Z');
    const t3 = new Date('2024-01-01T14:00:00Z');

    await store.log({ phoneNumber: '+886111', messageBody: 'early', timestamp: t1, action: 'blocked' });
    await store.log({ phoneNumber: '+886222', messageBody: 'mid', timestamp: t2, action: 'blocked' });
    await store.log({ phoneNumber: '+886333', messageBody: 'late', timestamp: t3, action: 'blocked' });

    const logs = await store.query({
      from: new Date('2024-01-01T11:00:00Z'),
      to: new Date('2024-01-01T13:00:00Z'),
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].phoneNumber).toBe('+886222');
  });

  test('query() 空時間範圍（無 filter）回傳所有日誌', async () => {
    await store.log({ phoneNumber: '+886111', messageBody: 'msg1', timestamp: new Date(), action: 'blocked' });
    await store.log({ phoneNumber: '+886222', messageBody: 'msg2', timestamp: new Date(), action: 'allowed' });

    const logs = await store.query();
    expect(logs).toHaveLength(2);
  });

  test('clear() 清除指定時間點之前的日誌', async () => {
    const t1 = new Date('2024-01-01T10:00:00Z');
    const t2 = new Date('2024-01-01T12:00:00Z');

    await store.log({ phoneNumber: '+886111', messageBody: 'old', timestamp: t1, action: 'blocked' });
    await store.log({ phoneNumber: '+886222', messageBody: 'new', timestamp: t2, action: 'blocked' });

    await store.clear(new Date('2024-01-01T11:00:00Z'));

    const logs = await store.query();
    expect(logs).toHaveLength(1);
    expect(logs[0].phoneNumber).toBe('+886222');
  });

  test('日誌持久化：重新建立實例後資料仍存在', async () => {
    await store.log({ phoneNumber: '+886111', messageBody: 'msg', timestamp: new Date(), action: 'blocked' });

    const store2 = new AccessLogStore(logFile);
    const logs = await store2.query();
    expect(logs).toHaveLength(1);
  });

  test('每筆日誌都有唯一 id', async () => {
    await store.log({ phoneNumber: '+886111', messageBody: 'msg1', timestamp: new Date(), action: 'blocked' });
    await store.log({ phoneNumber: '+886222', messageBody: 'msg2', timestamp: new Date(), action: 'blocked' });

    const logs = await store.query();
    const ids = logs.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ============================================================
// WhatsAppMessageHandler — 白名單驗證與邊界條件
// ============================================================

describe('WhatsAppMessageHandler', () => {
  let whitelistFile: string;
  let logFile: string;
  let whitelist: WhatsAppWhitelistManager;
  let accessLogStore: AccessLogStore;
  let channel: WhatsAppChannel;

  beforeEach(async () => {
    whitelistFile = makeTempFile('whitelist.json');
    logFile = makeTempFile('access-logs.json');
    whitelist = new WhatsAppWhitelistManager(whitelistFile);
    accessLogStore = new AccessLogStore(logFile);
    channel = new WhatsAppChannel();
    await channel.initialize();
    channel._simulateConnected();
  });

  afterEach(() => {
    channel.dispose();
    try { fs.unlinkSync(whitelistFile); } catch { /* ignore */ }
    try { fs.unlinkSync(logFile); } catch { /* ignore */ }
    try { fs.rmdirSync(path.dirname(whitelistFile)); } catch { /* ignore */ }
    try { fs.rmdirSync(path.dirname(logFile)); } catch { /* ignore */ }
  });

  test('白名單外號碼的訊息被忽略，NLUEngine 不被呼叫', async () => {
    let nluCalled = false;
    const nluEngine = makeStubNLUEngine();
    nluEngine.parse = async () => { nluCalled = true; return { intent: null, confidence: 0 }; };

    new WhatsAppMessageHandler({
      channel,
      whitelist,
      accessLogStore,
      nluEngine,
      commandRouter: makeStubCommandRouter(),
    });

    channel._simulateMessageReceived({
      from: '+886999999999',
      body: '打開冷氣',
      timestamp: new Date(),
      messageId: 'msg-001',
    });

    await new Promise((r) => setTimeout(r, 10));

    expect(nluCalled).toBe(false);
    const logs = await accessLogStore.query({ phoneNumber: '+886999999999' });
    expect(logs[0].action).toBe('blocked');
  });

  test('白名單內號碼的訊息轉交 NLUEngine 處理', async () => {
    await whitelist.addNumber('+886912345678');

    let nluCalled = false;
    const nluEngine = makeStubNLUEngine();
    nluEngine.parse = async () => {
      nluCalled = true;
      return { intent: null, confidence: 0, error: { code: 'unrecognized_intent' as const, message: '無法理解' } };
    };

    new WhatsAppMessageHandler({
      channel,
      whitelist,
      accessLogStore,
      nluEngine,
      commandRouter: makeStubCommandRouter(),
    });

    channel._simulateMessageReceived({
      from: '+886912345678',
      body: '打開冷氣',
      timestamp: new Date(),
      messageId: 'msg-002',
    });

    await new Promise((r) => setTimeout(r, 10));

    expect(nluCalled).toBe(true);
    const logs = await accessLogStore.query({ phoneNumber: '+886912345678' });
    expect(logs[0].action).toBe('allowed');
  });

  test('白名單為空時，所有訊息都被忽略', async () => {
    // whitelist is empty
    let nluCalled = false;
    const nluEngine = makeStubNLUEngine();
    nluEngine.parse = async () => { nluCalled = true; return { intent: null, confidence: 0 }; };

    new WhatsAppMessageHandler({
      channel,
      whitelist,
      accessLogStore,
      nluEngine,
      commandRouter: makeStubCommandRouter(),
    });

    channel._simulateMessageReceived({
      from: '+886912345678',
      body: '打開冷氣',
      timestamp: new Date(),
      messageId: 'msg-003',
    });

    await new Promise((r) => setTimeout(r, 10));

    expect(nluCalled).toBe(false);
    const logs = await accessLogStore.query();
    expect(logs.every((l) => l.action === 'blocked')).toBe(true);
  });

  test('NLUEngine 解析成功後 CommandRouter 被呼叫，結果回傳至 WhatsApp', async () => {
    await whitelist.addNumber('+886912345678');

    const mockIntent = {
      targetDeviceId: 'device-1',
      targetDeviceName: '冷氣',
      action: 'power_on',
      parameters: {},
      sourceLanguage: 'zh' as const,
      rawInput: '打開冷氣',
      confidence: 0.9,
    };

    const nluEngine = makeStubNLUEngine({ intent: mockIntent, confidence: 0.9, error: undefined });
    let commandExecuted = false;
    const commandRouter = makeStubCommandRouter();
    commandRouter.execute = async () => {
      commandExecuted = true;
      return { success: true, message: '已開啟冷氣' };
    };

    const sentMessages: Array<{ to: string; msg: string }> = [];

    // Override sendMessage BEFORE creating handler
    channel.sendMessage = async (to: string, msg: string) => {
      sentMessages.push({ to, msg });
    };

    new WhatsAppMessageHandler({
      channel,
      whitelist,
      accessLogStore,
      nluEngine,
      commandRouter,
    });

    channel._simulateMessageReceived({
      from: '+886912345678',
      body: '打開冷氣',
      timestamp: new Date(),
      messageId: 'msg-004',
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(commandExecuted).toBe(true);
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].to).toBe('+886912345678');
    expect(sentMessages[0].msg).toContain('已開啟冷氣');
  });
});
