import { WhatsAppMessage } from '../../types';
import type { WhatsAppChannel } from './WhatsAppChannel';
import type { WhatsAppWhitelistManager } from './WhatsAppWhitelistManager';
import type { AccessLogStore } from './AccessLogStore';
import type { NLUEngine } from '../nlu/NLUEngine';
import type { CommandRouter } from '../commandrouter/CommandRouter';

// ============================================================
// WhatsAppMessageHandler — 串接 WhatsApp 訊息處理流程
// WhatsApp 訊息 → 白名單驗證 → AccessLogStore → NLUEngine → CommandRouter → 回傳結果
// ============================================================

export interface WhatsAppMessageHandlerOptions {
  channel: WhatsAppChannel;
  whitelist: WhatsAppWhitelistManager;
  accessLogStore: AccessLogStore;
  nluEngine: NLUEngine;
  commandRouter: CommandRouter;
}

export class WhatsAppMessageHandler {
  private readonly channel: WhatsAppChannel;
  private readonly whitelist: WhatsAppWhitelistManager;
  private readonly accessLogStore: AccessLogStore;
  private readonly nluEngine: NLUEngine;
  private readonly commandRouter: CommandRouter;

  constructor(options: WhatsAppMessageHandlerOptions) {
    this.channel = options.channel;
    this.whitelist = options.whitelist;
    this.accessLogStore = options.accessLogStore;
    this.nluEngine = options.nluEngine;
    this.commandRouter = options.commandRouter;

    // 監聽 WhatsApp 訊息
    this.channel.onMessageReceived((message) => {
      void this._handleMessage(message);
    });
  }

  // --------------- Private Handler ---------------

  private async _handleMessage(message: WhatsAppMessage): Promise<void> {
    const { from, body, timestamp } = message;

    // 1. 驗證白名單
    const allowed = await this.whitelist.isWhitelisted(from);

    if (!allowed) {
      // 白名單外：記錄存取嘗試日誌，忽略指令
      await this.accessLogStore.log({
        phoneNumber: from,
        messageBody: body,
        timestamp,
        action: 'blocked',
      });
      console.log(`[WhatsAppMessageHandler] Blocked message from non-whitelisted number: ${from}`);
      return;
    }

    // 2. 白名單內：記錄允許日誌
    await this.accessLogStore.log({
      phoneNumber: from,
      messageBody: body,
      timestamp,
      action: 'allowed',
    });

    // 3. NLUEngine 解析意圖
    let nluResult;
    try {
      nluResult = await this.nluEngine.parse(body);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`[WhatsAppMessageHandler] NLUEngine error: ${errMsg}`);
      await this.channel.sendMessage(from, `解析指令時發生錯誤：${errMsg}`);
      return;
    }

    if (!nluResult.intent || nluResult.error) {
      const errorMsg = nluResult.error?.message ?? '無法理解指令，請重新描述';
      const suggestions = nluResult.error?.suggestions;
      const reply = suggestions
        ? `${errorMsg}\n範例：${suggestions.join('、')}`
        : errorMsg;
      await this.channel.sendMessage(from, reply);
      return;
    }

    // 4. CommandRouter 執行指令
    let executionResult;
    try {
      executionResult = await this.commandRouter.execute(nluResult.intent);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`[WhatsAppMessageHandler] CommandRouter error: ${errMsg}`);
      await this.channel.sendMessage(from, `執行指令時發生錯誤：${errMsg}`);
      return;
    }

    // 5. 回傳執行結果至 WhatsApp
    const reply = executionResult.success
      ? `✅ ${executionResult.message}`
      : `❌ ${executionResult.message}`;
    await this.channel.sendMessage(from, reply);
  }
}
