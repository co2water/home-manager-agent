import { WhatsAppConnectionStatus, WhatsAppMessage } from '../../types';

// ============================================================
// WhatsAppChannel — WhatsApp 通訊頻道模組
// TODO: 後續接入 Baileys (https://github.com/WhiskeySockets/Baileys)
// ============================================================

const QR_TIMEOUT_MS = 60_000; // QR 碼綁定逾時 60 秒
const MAX_RECONNECT_INTERVAL_MS = 5 * 60 * 1000; // 最大重連間隔 5 分鐘
const BASE_RECONNECT_INTERVAL_MS = 1_000; // 初始重連間隔 1 秒

export interface PendingMessage {
  phoneNumber: string;
  message: string;
  failedAt: Date;
  retryCount: number;
}

export class WhatsAppChannel {
  private status: WhatsAppConnectionStatus = 'disconnected';
  private currentQRCode: string | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private qrTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingMessages: PendingMessage[] = [];

  // Event callbacks
  private qrReadyCallbacks: Array<(qrData: string) => void> = [];
  private connectedCallbacks: Array<() => void> = [];
  private disconnectedCallbacks: Array<(reason: string) => void> = [];
  private messageReceivedCallbacks: Array<(message: WhatsAppMessage) => void> = [];

  // --------------- Public API ---------------

  /**
   * 初始化 WhatsApp 連線
   * TODO: 接入 Baileys — 建立 WhatsApp socket 連線，監聽 QR 碼與連線事件
   */
  async initialize(): Promise<void> {
    this.status = 'connecting';
    // TODO: Baileys integration
    // const { default: makeWASocket, DisconnectReason, useMultiFileAuthState } = await import('@whiskeysockets/baileys');
    // const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
    // const sock = makeWASocket({ auth: state });
    // sock.ev.on('connection.update', (update) => { ... });
    // sock.ev.on('messages.upsert', (m) => { ... });

    // Stub: 模擬 QR 碼就緒
    this._startQRTimeout();
    this._emitQRCode('stub-qr-code-data-base64');
  }

  /**
   * 回傳目前的 QR 碼資料（base64 或 URL）
   * TODO: 接入 Baileys — 從 connection.update 事件取得 QR 碼
   */
  async getQRCode(): Promise<string> {
    if (this.currentQRCode) {
      return this.currentQRCode;
    }
    // Stub: 產生新的 QR 碼
    const qr = `stub-qr-${Date.now()}`;
    this._emitQRCode(qr);
    return qr;
  }

  onQRCodeReady(callback: (qrData: string) => void): void {
    this.qrReadyCallbacks.push(callback);
  }

  onConnected(callback: () => void): void {
    this.connectedCallbacks.push(callback);
  }

  onDisconnected(callback: (reason: string) => void): void {
    this.disconnectedCallbacks.push(callback);
  }

  /**
   * 傳送 WhatsApp 訊息
   * TODO: 接入 Baileys — sock.sendMessage(phoneNumber + '@s.whatsapp.net', { text: message })
   */
  async sendMessage(phoneNumber: string, message: string): Promise<void> {
    if (this.status !== 'connected') {
      // 記錄失敗日誌，標記為待重送
      const pending: PendingMessage = {
        phoneNumber,
        message,
        failedAt: new Date(),
        retryCount: 0,
      };
      this.pendingMessages.push(pending);
      console.error(
        `[WhatsAppChannel] sendMessage failed — not connected. Queued for retry: ${phoneNumber}`,
      );
      return;
    }
    // TODO: Baileys — await sock.sendMessage(phoneNumber + '@s.whatsapp.net', { text: message });
    console.log(`[WhatsAppChannel] sendMessage stub: to=${phoneNumber}, message=${message}`);
  }

  onMessageReceived(callback: (message: WhatsAppMessage) => void): void {
    this.messageReceivedCallbacks.push(callback);
  }

  getConnectionStatus(): WhatsAppConnectionStatus {
    return this.status;
  }

  /**
   * 手動觸發重連
   */
  async reconnect(): Promise<void> {
    this._clearReconnectTimer();
    await this._doReconnect();
  }

  /**
   * 取得待重送訊息清單（供測試與監控使用）
   */
  getPendingMessages(): PendingMessage[] {
    return [...this.pendingMessages];
  }

  /**
   * Releases internal timers so tests and process shutdown can complete cleanly.
   */
  dispose(): void {
    this._clearQRTimeout();
    this._clearReconnectTimer();
    this.currentQRCode = null;
    this.status = 'disconnected';
  }

  // --------------- Internal Helpers ---------------

  /** 模擬連線成功（供測試使用） */
  _simulateConnected(): void {
    this._clearQRTimeout();
    this.status = 'connected';
    this.reconnectAttempts = 0;
    this.currentQRCode = null;
    this.connectedCallbacks.forEach((cb) => cb());
    // 重送待發訊息
    this._retryPendingMessages();
  }

  /** 模擬連線中斷（供測試使用） */
  _simulateDisconnected(reason: string): void {
    this.status = 'disconnected';
    this.disconnectedCallbacks.forEach((cb) => cb(reason));
    this._scheduleReconnect();
  }

  /** 模擬收到訊息（供測試使用） */
  _simulateMessageReceived(message: WhatsAppMessage): void {
    this.messageReceivedCallbacks.forEach((cb) => cb(message));
  }

  private _emitQRCode(qrData: string): void {
    this.status = 'qr_pending';
    this.currentQRCode = qrData;
    this.qrReadyCallbacks.forEach((cb) => cb(qrData));
  }

  private _startQRTimeout(): void {
    this._clearQRTimeout();
    this.qrTimeoutTimer = setTimeout(() => {
      if (this.status === 'qr_pending') {
        console.log('[WhatsAppChannel] QR code timed out, generating new QR code');
        // 自動產生新的 QR 碼
        const newQR = `stub-qr-refresh-${Date.now()}`;
        this._emitQRCode(newQR);
        this._startQRTimeout(); // 重新計時
      }
    }, QR_TIMEOUT_MS);
  }

  private _clearQRTimeout(): void {
    if (this.qrTimeoutTimer !== null) {
      clearTimeout(this.qrTimeoutTimer);
      this.qrTimeoutTimer = null;
    }
  }

  /**
   * 指數退避重連策略
   * 間隔 = min(BASE * 2^attempts, MAX_INTERVAL)
   */
  private _scheduleReconnect(): void {
    this._clearReconnectTimer();
    const interval = Math.min(
      BASE_RECONNECT_INTERVAL_MS * Math.pow(2, this.reconnectAttempts),
      MAX_RECONNECT_INTERVAL_MS,
    );
    console.log(
      `[WhatsAppChannel] Scheduling reconnect in ${interval}ms (attempt ${this.reconnectAttempts + 1})`,
    );
    this.reconnectTimer = setTimeout(() => {
      void this._doReconnect();
    }, interval);
  }

  private _clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private async _doReconnect(): Promise<void> {
    this.reconnectAttempts += 1;
    console.log(`[WhatsAppChannel] Reconnecting... attempt ${this.reconnectAttempts}`);
    await this.initialize();
  }

  private _retryPendingMessages(): void {
    const toRetry = [...this.pendingMessages];
    this.pendingMessages = [];
    for (const pending of toRetry) {
      void this.sendMessage(pending.phoneNumber, pending.message);
    }
  }

  /** 計算下次重連間隔（供測試驗證指數退避策略） */
  getNextReconnectIntervalMs(): number {
    return Math.min(
      BASE_RECONNECT_INTERVAL_MS * Math.pow(2, this.reconnectAttempts),
      MAX_RECONNECT_INTERVAL_MS,
    );
  }
}
