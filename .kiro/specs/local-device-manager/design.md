# 技術設計文件：local-device-manager

## 概覽（Overview）

本應用程式為一套純本地端的智慧家庭裝置管理工具，支援透過 WiFi（mDNS/Bonjour）與藍牙（BLE）探索、連線、設定及管理家庭網路內的智慧裝置，並透過 IR 橋接器（IRBridge）控制僅具備紅外線能力的裝置。所有操作均在本地端完成，不依賴任何雲端服務。

核心設計目標：
- 前後端分離架構，後端（Node.js）負責裝置通訊與業務邏輯，前端（React）負責 UI 呈現
- 模組化架構，各功能模組（Scanner、Connector、Configurator、DeviceRegistry、CommandRouter）職責分離
- 支援 WiFi、BT、IR 三種通訊協定的統一管理介面
- 本地持久化儲存裝置資訊與會話記錄，確保離線可用性
- 支援至少 10 個裝置的並行連線管理
- 參考 OpenClaw Office 設計風格的視覺化管理介面（Dashboard、ChatWorkspace、DeviceCard）
- 整合 WhatsApp 通訊頻道，支援遠端文字指令控制與白名單安全機制，含存取日誌記錄
- 自然語言裝置控制（NLUEngine），採用可插拔架構（規則引擎 + 可選 LLM），支援中英文意圖識別、DeviceNameResolver 模糊名稱匹配、上下文理解與語音輸入
- CommandRouter 統一指令路由，根據意圖類型分派至對應執行模組

---

## 架構（Architecture）

系統採用前後端分離的分層架構，分為前端 UI 層與後端服務層（Node.js）。由於 Baileys（WhatsApp 通訊）、mDNS/BLE 掃描等功能需要系統級 API，無法在瀏覽器端運行，因此需要一個本地 Node.js 後端服務。前端透過 HTTP REST API 與 WebSocket 與後端通訊。

- **前端（瀏覽器）**：UI 層（React + Tailwind CSS）、ChatSessionStore（本地持久化）、SpeechRecognizer（Web Speech API）
- **後端（Node.js + Express/Fastify）**：Scanner、Connector、Configurator、IRController、HealthMonitor、WhatsAppChannel、NLUEngine、DeviceRegistry、CommandRouter、DeviceNameResolver、AccessLogStore

```mermaid
graph TD
    subgraph Frontend[前端 - 瀏覽器]
        subgraph UILayer[UI 層]
            Dashboard[Dashboard - 總覽頁面]
            ChatWorkspace[ChatWorkspace - 對話式控制]
            DeviceCard[DeviceCard - 裝置卡片元件]
            DeviceList[裝置清單 / 控制介面 / 設定介面]
            WhatsAppMgmt[WhatsApp 管理介面]
            IRControlPage[IR 裝置控制介面]
            DeviceConfigPage[裝置設定介面]
            SettingsPage[設定頁面]
        end
        ChatSessionStore[ChatSessionStore - 本地會話持久化]
        SpeechRec[SpeechRecognizer - Web Speech API]
        ReactRouter[React Router - 前端路由]
    end

    subgraph Backend[後端 - Node.js]
        subgraph BackendAPI[REST API + WebSocket 層]
            RESTAPI[REST API 端點]
            WSServer[WebSocket 事件推送]
        end

        subgraph BL[業務邏輯層]
            Scanner[Scanner 模組]
            Connector[Connector 模組]
            Configurator[Configurator 模組]
            IRController[IRController 模組]
            HealthMonitor[HealthMonitor 模組]
            WhatsAppChannel[WhatsAppChannel 模組]
            CommandRouter[CommandRouter - 指令路由]
            NLUEngine[NLUEngine 模組]
        end

        subgraph NLUSub[NLUEngine 子模組]
            IntentParser[IntentParser - 意圖識別]
            DeviceNameResolver[DeviceNameResolver - 名稱模糊匹配]
            ConversationCtx[ConversationContext - 上下文維護]
            NLUProvider[NLUProvider - 可插拔 NLU 實作]
        end

        subgraph DL[資料層]
            DeviceRegistry[DeviceRegistry - 本地 JSON]
            AccessLogStore[AccessLogStore - 存取日誌]
        end
    end

    UILayer -->|HTTP REST API| RESTAPI
    UILayer -->|WebSocket| WSServer
    ChatWorkspace --> ChatSessionStore
    ChatWorkspace --> SpeechRec
    ReactRouter --> UILayer

    RESTAPI --> CommandRouter
    CommandRouter --> Connector
    CommandRouter --> Configurator
    CommandRouter --> IRController

    WhatsAppChannel --> NLUEngine
    RESTAPI --> NLUEngine
    NLUEngine --> NLUSub
    NLUEngine --> DeviceRegistry
    DeviceNameResolver --> DeviceRegistry

    Scanner --> DeviceRegistry
    Connector --> DeviceRegistry
    Configurator --> DeviceRegistry
    IRController --> DeviceRegistry
    HealthMonitor --> DeviceRegistry
    WhatsAppChannel --> AccessLogStore
```

### 前後端通訊層

```mermaid
graph LR
    subgraph 前端
        UI[React UI]
    end
    subgraph 後端
        API[REST API]
        WS[WebSocket Server]
    end
    UI -->|HTTP Request| API
    UI <-->|WebSocket| WS
```

前端透過以下方式與後端通訊：
- **REST API**：裝置 CRUD、掃描控制、設定讀寫、指令執行等請求-回應式操作
- **WebSocket**：裝置狀態變更、掃描發現新裝置、WhatsApp QR 碼就緒、聊天流式傳輸等即時事件推送

### 通訊協定層（後端）

```mermaid
graph LR
    Scanner --> mDNS[mDNS/Bonjour - WiFi 裝置探索]
    Scanner --> BLE[BLE Advertisement - 藍牙裝置探索]
    Scanner --> IRScan[mDNS - IRBridge 探索]
    Connector --> TCP[TCP/IP - WiFi 裝置連線]
    Connector --> BTStack[BT Stack - 藍牙配對連線]
    IRController --> HTTP_IR[HTTP/WebSocket - IRBridge 通訊]
    WhatsAppChannel --> Baileys[Baileys - WhatsApp 自託管網關]
    SpeechRecognizer --> WebSpeech[Web Speech API - 前端瀏覽器]
```

### 並行管理模型

HealthMonitor 使用定時器池（Timer Pool）對每個已連線裝置獨立維護心跳檢查，確保單一裝置的狀態變化不影響其他裝置。

---

## 元件與介面（Components and Interfaces）

### Scanner

負責探索區域網路與藍牙範圍內的裝置，包含 IRBridge。

```typescript
interface Scanner {
  startScan(): void;
  stopScan(): void;
  onDeviceDiscovered(callback: (device: DiscoveredDevice) => void): void;
  onScanTimeout(callback: () => void): void;
  refreshInterval: number; // 預設 30 秒
  timeoutDuration: number; // 預設 60 秒
}

interface DiscoveredDevice {
  id: string;
  name: string;
  type: DeviceType;
  connectionMethod: 'WiFi' | 'BT' | 'IRBridge';
  address: string; // IP 或 MAC
  metadata: Record<string, unknown>;
}

type DeviceType = 'smart_plug' | 'light' | 'thermostat' | 'ir_gateway' | 'ir_adapter' | 'unknown';
```

### Connector

負責建立與裝置的連線，處理憑證輸入與藍牙配對流程。

```typescript
interface Connector {
  connect(device: DiscoveredDevice, credentials?: Credentials): Promise<ConnectionResult>;
  disconnect(deviceId: string): Promise<void>;
  onCredentialsRequired(callback: (device: DiscoveredDevice) => Promise<Credentials>): void;
}

interface Credentials {
  password?: string;
  pairingCode?: string;
  pairingKey?: string;
}

interface ConnectionResult {
  success: boolean;
  profile?: ConnectionProfile;
  error?: ConnectionError;
}

interface ConnectionError {
  code: string;
  message: string;
  retryable: boolean;
}
```

### Configurator

負責讀取、寫入裝置設定，以及 JSON 設定檔的解析與序列化。

```typescript
interface Configurator {
  readConfig(deviceId: string): Promise<DeviceConfig>;
  writeConfig(deviceId: string, config: DeviceConfig): Promise<WriteResult>;
  exportConfig(deviceId: string): Promise<string>; // JSON 字串
  importConfig(deviceId: string, json: string): Promise<WriteResult>;
  parseConfig(json: string): Result<DeviceConfig, ParseError>;
  serializeConfig(config: DeviceConfig): string; // pretty-print JSON
  batchWriteConfig(deviceIds: string[], config: DeviceConfig): Promise<BatchResult>;
}

interface WriteResult {
  success: boolean;
  verifiedConfig?: DeviceConfig;
  error?: string;
}

interface ParseError {
  message: string;
  line?: number;
  column?: number;
  position?: number;
}

interface BatchResult {
  results: Array<{ deviceId: string; success: boolean; error?: string }>;
}

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
```

### IRController

負責透過 IRBridge 傳送 IRCommand 至 IRDevice。

```typescript
interface IRController {
  sendCommand(bridgeId: string, deviceId: string, command: IRCommand): Promise<IRCommandResult>;
  listIRDevices(bridgeId: string): Promise<IRDevice[]>;
  getControlInterface(irDeviceId: string): Promise<ControlInterface>;
}

interface IRCommand {
  deviceId: string;
  action: string; // 如 'power', 'volume_up', 'temperature_set'
  value?: number | string;
  protocol?: string; // 如 'NEC', 'Sony', 'RC5'
  rawCode?: string;
}

interface IRCommandResult {
  success: boolean;
  sentAt?: Date;
  error?: string;
}

interface ControlInterface {
  buttons: ControlButton[];
}

interface ControlButton {
  id: string;
  label: string;
  action: string;
  icon?: string;
}
```

### HealthMonitor

負責定期檢查已連線裝置的連線狀態。

```typescript
interface HealthMonitor {
  startMonitoring(deviceId: string): void;
  stopMonitoring(deviceId: string): void;
  onDeviceOffline(callback: (deviceId: string) => void): void;
  checkInterval: number; // 預設 15 秒
  offlineThreshold: number; // 預設 30 秒
}
```

### DeviceRegistry

本地持久化儲存，管理所有已知裝置的 ConnectionProfile。

```typescript
interface DeviceRegistry {
  save(profile: ConnectionProfile): Promise<void>;
  load(deviceId: string): Promise<ConnectionProfile | null>;
  loadAll(): Promise<ConnectionProfile[]>;
  delete(deviceId: string): Promise<void>;
  updateStatus(deviceId: string, status: DeviceStatus): Promise<void>;
}

type DeviceStatus = 'connected' | 'disconnected' | 'offline' | 'connecting';
```

### ChatWorkspace

參考 OpenClaw Office 設計的對話式控制工作區，支援會話管理、流式傳輸與指令路由。

```typescript
interface ChatWorkspace {
  createSession(): ChatSession;
  switchSession(sessionId: string): void;
  getActiveSession(): ChatSession | null;
  listSessions(): ChatSession[];
  deleteSession(sessionId: string): void;
  sendMessage(sessionId: string, message: string): void;
  onStreamChunk(callback: (sessionId: string, chunk: string) => void): void;
  onResponseComplete(callback: (sessionId: string, fullResponse: string) => void): void;
}

interface ChatSession {
  id: string;
  title: string;
  createdAt: Date;
  messages: ChatMessage[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'system';
  content: string;
  timestamp: Date;
  deviceIntent?: DeviceIntent; // 若為裝置控制指令，附帶解析結果
  executionResult?: ExecutionResult;
}

interface ExecutionResult {
  success: boolean;
  message: string;
  deviceId?: string;
}
```

### WhatsAppChannel

負責與 WhatsApp 建立通訊頻道，處理 QR 碼綁定、訊息收發、白名單管理與自動重連。

```typescript
interface WhatsAppChannel {
  initialize(): Promise<void>;
  getQRCode(): Promise<string>; // 回傳 QR 碼資料（base64 或 URL）
  onQRCodeReady(callback: (qrData: string) => void): void;
  onConnected(callback: () => void): void;
  onDisconnected(callback: (reason: string) => void): void;
  sendMessage(phoneNumber: string, message: string): Promise<void>;
  onMessageReceived(callback: (message: WhatsAppMessage) => void): void;
  getConnectionStatus(): WhatsAppConnectionStatus;
  reconnect(): Promise<void>;
}

interface WhatsAppMessage {
  from: string;       // 發送者電話號碼
  body: string;       // 訊息內容
  timestamp: Date;
  messageId: string;
}

type WhatsAppConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'qr_pending';

interface WhatsAppWhitelistManager {
  addNumber(phoneNumber: string): Promise<void>;
  removeNumber(phoneNumber: string): Promise<void>;
  isWhitelisted(phoneNumber: string): Promise<boolean>;
  listNumbers(): Promise<string[]>;
}
```

### NLUEngine

自然語言理解引擎，負責將使用者的自然語言輸入解析為具體的裝置操作意圖。包含 IntentParser、ConversationContext、SpeechRecognizer 與 DeviceNameResolver 四個子模組。採用可插拔架構，支援規則引擎與 LLM 兩種 NLU 實作。

```typescript
interface NLUEngine {
  parse(input: string, context?: ConversationContext): Promise<NLUResult>;
  parseFromSpeech(audioStream: ReadableStream): Promise<NLUResult>;
  resetContext(sessionId: string): void;
  getSupportedLanguages(): string[]; // 至少 ['zh', 'en']
}

interface NLUResult {
  intent: DeviceIntent | null;
  confidence: number;          // 0.0 ~ 1.0
  alternatives?: DeviceIntent[]; // 多個候選裝置時提供
  error?: NLUError;
}

interface NLUError {
  code: 'unrecognized_intent' | 'ambiguous_device' | 'missing_parameter';
  message: string;
  suggestions?: string[]; // 範例指令提示
}

interface IntentParser {
  extractIntent(text: string, language: 'zh' | 'en'): DeviceIntent | null;
  extractEntities(text: string): Entity[];
}

interface Entity {
  type: 'device_name' | 'action' | 'parameter' | 'location';
  value: string;
  startIndex: number;
  endIndex: number;
}

interface SpeechRecognizer {
  startListening(language: 'zh' | 'en'): void;
  stopListening(): void;
  onResult(callback: (transcript: string, isFinal: boolean) => void): void;
  onError(callback: (error: SpeechError) => void): void;
  isSupported(): boolean;
}

interface SpeechError {
  code: 'not_supported' | 'no_permission' | 'network_error' | 'no_speech';
  message: string;
}
```

### DeviceNameResolver（NLUEngine 子模組）

負責將使用者提及的裝置名稱（如「客廳冷氣」）模糊匹配至 DeviceRegistry 中的 deviceId。IntentParser 提取出裝置名稱後，透過 DeviceNameResolver 查詢 DeviceRegistry 進行名稱 → ID 的模糊匹配，支援部分匹配與別名匹配。

```typescript
interface DeviceNameResolver {
  resolve(deviceName: string): Promise<ResolveResult>;
  registerAlias(deviceId: string, alias: string): Promise<void>;
  listAliases(deviceId: string): Promise<string[]>;
}

interface ResolveResult {
  matched: boolean;
  deviceId?: string;
  candidates?: Array<{ deviceId: string; name: string; score: number }>;
}
```

### NLUProvider（可插拔 NLU 實作）

NLUEngine 的技術選型採用可插拔架構，預設使用規則引擎處理簡單指令，可選啟用 LLM 處理複雜指令：

- **基礎層（預設）**：RuleBasedNLUProvider — 規則引擎 + 關鍵詞匹配，處理簡單指令（如「打開冷氣」「關燈」）
- **進階層（可選）**：LLMNLUProvider — 調用本地 LLM（如 Ollama）或雲端 LLM API（如 OpenAI）處理複雜指令

```typescript
interface NLUProvider {
  parse(input: string, context?: ConversationContext): Promise<NLUResult>;
  getName(): string;
}

class RuleBasedNLUProvider implements NLUProvider {
  // 規則引擎 + 關鍵詞匹配
  // 支援中英文常見指令模式
  // 如：「打開/關閉 + 裝置名稱」、「turn on/off + device name」
  parse(input: string, context?: ConversationContext): Promise<NLUResult>;
  getName(): string; // 'rule-based'
}

class LLMNLUProvider implements NLUProvider {
  // 調用 LLM API 進行意圖解析
  // 支援 Ollama（本地）或 OpenAI（雲端）
  parse(input: string, context?: ConversationContext): Promise<NLUResult>;
  getName(): string; // 'llm'
}
```

### CommandRouter

統一的指令路由層，負責接收 NLUEngine 解析出的 DeviceIntent，根據 action 類型與目標裝置類型路由至對應的執行模組（Connector、Configurator 或 IRController）。

```typescript
interface CommandRouter {
  execute(intent: DeviceIntent): Promise<ExecutionResult>;
  registerHandler(actionPattern: string, handler: CommandHandler): void;
}

interface CommandHandler {
  canHandle(intent: DeviceIntent): boolean;
  execute(intent: DeviceIntent): Promise<ExecutionResult>;
}
```

路由規則：
- `power_on` / `power_off` → 根據裝置類型路由至 Connector（WiFi/BT 裝置）或 IRController（IR 裝置）
- `set_temperature` / `set_volume` 等參數設定 → Configurator 或 IRController
- `connect` / `disconnect` → Connector
- 自訂 action → 透過 `registerHandler` 擴充

### ChatSessionStore

負責 ChatWorkspace 的會話持久化儲存，確保頁面刷新後不會遺失對話記錄。使用瀏覽器端的 localStorage 或 IndexedDB 儲存。

```typescript
interface ChatSessionStore {
  saveSession(session: ChatSession): Promise<void>;
  loadSession(sessionId: string): Promise<ChatSession | null>;
  loadAllSessions(): Promise<ChatSession[]>;
  deleteSession(sessionId: string): Promise<void>;
  appendMessage(sessionId: string, message: ChatMessage): Promise<void>;
}
```

### AccessLogStore

負責記錄 WhatsApp 白名單外號碼的存取嘗試日誌，供安全審計使用。

```typescript
interface AccessLog {
  id: string;
  phoneNumber: string;
  messageBody: string;
  timestamp: Date;
  action: 'blocked' | 'allowed';
}

interface AccessLogStore {
  log(entry: AccessLog): Promise<void>;
  query(filter?: { from?: Date; to?: Date; phoneNumber?: string }): Promise<AccessLog[]>;
  clear(before: Date): Promise<void>;
}
```

### BackendAPI

後端 Node.js 服務提供的 REST API 與 WebSocket 事件定義。前端透過這些端點與後端通訊。

```typescript
// 後端 API 路由
interface BackendAPI {
  // Scanner
  'POST /api/scan/start': () => void;
  'POST /api/scan/stop': () => void;
  'GET /api/scan/devices': () => DiscoveredDevice[];

  // Connector
  'POST /api/devices/:id/connect': (credentials?: Credentials) => ConnectionResult;
  'POST /api/devices/:id/disconnect': () => void;

  // Configurator
  'GET /api/devices/:id/config': () => DeviceConfig;
  'PUT /api/devices/:id/config': (config: DeviceConfig) => WriteResult;
  'GET /api/devices/:id/config/export': () => string;
  'POST /api/devices/:id/config/import': (json: string) => WriteResult;

  // DeviceRegistry
  'GET /api/devices': () => ConnectionProfile[];
  'DELETE /api/devices/:id': () => void;

  // IRController
  'POST /api/ir/:bridgeId/command': (command: IRCommand) => IRCommandResult;
  'GET /api/ir/:bridgeId/devices': () => IRDevice[];

  // WhatsApp
  'GET /api/whatsapp/status': () => WhatsAppConnectionStatus;
  'GET /api/whatsapp/qr': () => string;
  'POST /api/whatsapp/whitelist': (phoneNumber: string) => void;
  'DELETE /api/whatsapp/whitelist/:phoneNumber': () => void;
  'GET /api/whatsapp/whitelist': () => string[];

  // NLU
  'POST /api/nlu/parse': (input: string, sessionId: string) => NLUResult;

  // CommandRouter
  'POST /api/command/execute': (intent: DeviceIntent) => ExecutionResult;

  // AccessLog
  'GET /api/access-logs': (filter?: { from?: Date; to?: Date; phoneNumber?: string }) => AccessLog[];

  // WebSocket 事件
  'ws://events': {
    'device:discovered': DiscoveredDevice;
    'device:status_changed': { deviceId: string; status: DeviceStatus };
    'device:offline': string;
    'scan:timeout': void;
    'whatsapp:qr_ready': string;
    'whatsapp:connected': void;
    'whatsapp:disconnected': string;
    'chat:stream_chunk': { sessionId: string; chunk: string };
  };
}
```

### 前端路由配置

使用 React Router 管理前端頁面路由：

```typescript
const routes = [
  { path: '/', element: <Dashboard /> },
  { path: '/devices', element: <DeviceList /> },
  { path: '/devices/:id/config', element: <DeviceConfigPage /> },
  { path: '/devices/:id/ir', element: <IRControlPage /> },
  { path: '/chat', element: <ChatWorkspace /> },
  { path: '/whatsapp', element: <WhatsAppManagement /> },
  { path: '/settings', element: <Settings /> },
];
```

---

## 資料模型（Data Models）

### ConnectionProfile

```typescript
interface ConnectionProfile {
  id: string;                        // 唯一識別碼（UUID）
  name: string;                      // 裝置名稱
  type: DeviceType;                  // 裝置類型
  connectionMethod: 'WiFi' | 'BT' | 'IRBridge';
  address: string;                   // IP 位址或 MAC 位址
  port?: number;                     // WiFi 裝置的連接埠
  macAddress?: string;               // MAC 位址
  pairingKey?: string;               // 藍牙配對金鑰（加密儲存）
  lastConnectedAt?: Date;            // 最後連線時間
  status: DeviceStatus;              // 目前狀態
  metadata: Record<string, unknown>; // 額外資訊
}
```

### DeviceConfig

```typescript
interface DeviceConfig {
  deviceId: string;
  parameters: ConfigParameter[];
  version?: string;
  updatedAt?: string; // ISO 8601
}

interface ConfigParameter {
  key: string;
  value: string | number | boolean;
  type: 'string' | 'number' | 'boolean';
  label?: string;
  writable: boolean;
}
```

### IRDevice

```typescript
interface IRDevice {
  id: string;
  name: string;
  category: 'air_conditioner' | 'tv' | 'fan' | 'other';
  bridgeId: string;          // 所屬 IRBridge 的 ID
  controlInterface: ControlInterface;
  protocol?: string;         // IR 協定（如 NEC、Sony）
}
```

### IRBridge（ConnectionProfile 的延伸）

```typescript
interface IRBridgeProfile extends ConnectionProfile {
  bridgeType: 'IRGateway' | 'IRAdapter';
  managedDevices: IRDevice[];
  firmwareVersion?: string;
}
```

### 持久化格式（DeviceRegistry）

DeviceRegistry 使用本地 JSON 檔案（或 SQLite）儲存，結構如下：

```json
{
  "version": "1.0",
  "profiles": [
    {
      "id": "uuid-1234",
      "name": "客廳冷氣遙控器",
      "type": "ir_gateway",
      "connectionMethod": "IRBridge",
      "address": "192.168.1.100",
      "status": "connected",
      "lastConnectedAt": "2024-01-01T12:00:00Z",
      "metadata": {}
    }
  ]
}
```

### DeviceIntent

NLUEngine 解析自然語言後產生的結構化意圖物件。

```typescript
interface DeviceIntent {
  targetDeviceId: string;
  targetDeviceName: string;       // 使用者提及的裝置名稱（如「客廳冷氣」）
  action: string;                 // 操作動作（如 'power_on', 'set_temperature', 'turn_off'）
  parameters: Record<string, string | number | boolean>; // 操作參數（如 { temperature: 26 }）
  sourceLanguage: 'zh' | 'en';
  rawInput: string;               // 原始自然語言輸入
  confidence: number;             // 解析信心度 0.0 ~ 1.0
}
```

### ConversationContext

NLUEngine 維護的對話上下文，用於理解代詞指代與省略語境。

```typescript
interface ConversationContext {
  sessionId: string;
  lastDeviceId?: string;          // 上一次操作的裝置 ID
  lastAction?: string;            // 上一次操作的動作
  lastDeviceName?: string;        // 上一次操作的裝置名稱
  history: ConversationTurn[];    // 對話歷史（最近 N 輪）
  maxHistoryLength: number;       // 預設 10 輪
}

interface ConversationTurn {
  input: string;
  intent: DeviceIntent | null;
  timestamp: Date;
}
```

### WhatsAppWhitelist

記錄允許透過 WhatsApp 控制裝置的電話號碼白名單。

```typescript
interface WhatsAppWhitelist {
  numbers: WhitelistEntry[];
}

interface WhitelistEntry {
  phoneNumber: string;            // 國際格式，如 '+886912345678'
  label?: string;                 // 備註名稱
  addedAt: Date;
  addedBy: string;                // 新增者識別
}
```

### AccessLog

記錄 WhatsApp 白名單外號碼的存取嘗試日誌。

```typescript
interface AccessLog {
  id: string;                     // 唯一識別碼（UUID）
  phoneNumber: string;            // 嘗試存取的電話號碼
  messageBody: string;            // 訊息內容
  timestamp: Date;                // 存取時間
  action: 'blocked' | 'allowed'; // 處理結果
}
```

### ChatSession 持久化格式

ChatSessionStore 使用瀏覽器端 localStorage 或 IndexedDB 儲存，結構如下：

```json
{
  "version": "1.0",
  "sessions": [
    {
      "id": "session-uuid-1",
      "title": "客廳裝置控制",
      "createdAt": "2024-01-01T12:00:00Z",
      "messages": [
        {
          "id": "msg-uuid-1",
          "role": "user",
          "content": "打開客廳冷氣",
          "timestamp": "2024-01-01T12:00:01Z"
        }
      ]
    }
  ]
}
```

---

## 正確性屬性（Correctness Properties）

*屬性（Property）是指在系統所有合法執行情境下都應成立的特性或行為——本質上是對系統應做什麼的形式化陳述。屬性作為人類可讀規格與機器可驗證正確性保證之間的橋樑。*

### 屬性 1：掃描發現的裝置必須顯示完整資訊

*對於任意* 一次掃描操作（WiFi mDNS、BLE 或 IRBridge 探索），Scanner 探索到的每一個裝置，在裝置清單中都必須包含裝置名稱、類型與連線方式（WiFi、BT 或 IRBridge）。IRBridge 還必須額外顯示其所管理的 IRDevice 清單。

**驗證需求：需求 1.1、1.2、1.3、7.1、7.2**

---

### 屬性 2：連線成功後 ConnectionProfile 必須可從 Registry 查詢

*對於任意* 一個已探索的裝置，若 Connector 成功建立連線，則 DeviceRegistry 中必須能查詢到該裝置的 ConnectionProfile，且其內容與連線時記錄的資訊等價。

**驗證需求：需求 2.2、5.1、5.2**

---

### 屬性 3：連線或指令失敗必須提供可重試的錯誤資訊

*對於任意* 連線嘗試失敗或 IRCommand 傳送失敗的情境，回傳的錯誤結果必須包含人類可讀的失敗原因，且必須標示為可重試（retryable）。

**驗證需求：需求 2.3、7.7**

---

### 屬性 4：設定寫入後重新讀取必須等價（round-trip）

*對於任意* 一組有效的裝置設定，成功寫入裝置後重新讀取，所得到的設定值必須與寫入的設定值語意等價。

**驗證需求：需求 3.4**

---

### 屬性 5：設定寫入失敗時原始設定值必須保持不變

*對於任意* 設定寫入失敗的情境，裝置的原始設定值必須保持不變，不得被部分覆寫或清空。

**驗證需求：需求 3.3**

---

### 屬性 6：JSON 設定檔序列化/反序列化 round-trip

*對於任意* 有效的 DeviceConfig 物件，將其序列化為 JSON（pretty-print）後再解析，所得到的物件必須與原始物件語意等價。此屬性同時驗證序列化輸出為合法 JSON 以及解析有效輸入的正確性。

**驗證需求：需求 4.1、4.3、4.4、3.5**

---

### 屬性 7：無效 JSON 解析必須回傳含位置的錯誤

*對於任意* 格式錯誤或無效的 JSON 字串，parseConfig 必須回傳包含錯誤位置資訊（行號、欄號或字元位置）的描述性錯誤，而非拋出未處理的例外。

**驗證需求：需求 4.2**

---

### 屬性 8：刪除裝置後 Registry 不再包含該裝置

*對於任意* 已存在於 DeviceRegistry 的裝置，執行刪除操作後，Registry 中不得再查詢到該裝置的 ConnectionProfile。

**驗證需求：需求 5.3**

---

### 屬性 9：多裝置（含 IRBridge）連線狀態互相獨立

*對於任意* 同時連線的多個裝置或 IRBridge 集合，其中一個裝置的狀態變更（如離線、斷線）不得影響其他裝置或 IRBridge 的連線狀態。

**驗證需求：需求 6.2、7.9**

---

### 屬性 10：批次設定結果數量與裝置數量一致

*對於任意* 裝置 ID 集合，對其執行 batchWriteConfig 後，回傳的結果陣列長度必須等於輸入的裝置數量，且每個結果必須對應一個裝置 ID。

**驗證需求：需求 6.3**

---

### 屬性 11：IRBridge 離線時 IRDevice 控制介面必須保留

*對於任意* 一個 IRBridge，當其無法連線或回應逾時時，App 必須保留對應 IRDevice 的控制介面（ControlInterface），不得移除或清空按鈕清單。

**驗證需求：需求 7.6**

---

### 屬性 12：DeviceIntent 序列化/反序列化 round-trip

*對於任意* 有效的 DeviceIntent 物件，將其序列化為文字描述後再解析，所得到的 DeviceIntent 必須與原始物件語意等價（targetDeviceId、action、parameters 均相同）。此屬性驗證 NLUEngine 的意圖表示在序列化與反序列化過程中不會遺失資訊。

**驗證需求：需求 10.9**

---

### 屬性 13：WhatsApp 白名單外的號碼指令必須被忽略

*對於任意* 電話號碼與指令組合，若該電話號碼不在 WhatsAppWhitelist 中，則 WhatsAppChannel 必須忽略該指令（不轉交 NLUEngine 處理），且必須記錄一筆存取嘗試日誌。反之，若電話號碼在白名單中，指令必須被正常處理。

**驗證需求：需求 9.5、9.6**

---

### 屬性 14：NLU 跨頻道行為一致性

*對於任意* 自然語言輸入文字，無論該輸入來自 ChatWorkspace 或 WhatsAppChannel，NLUEngine 必須產生語意等價的 DeviceIntent（相同的 targetDeviceId、action 與 parameters）。此屬性確保使用者在不同頻道獲得一致的控制體驗。

**驗證需求：需求 10.8、8.8**

---

### 屬性 15：Dashboard 裝置統計數據正確性

*對於任意* 一組裝置集合及其狀態，Dashboard 計算的統計數據（裝置總數、在線數、離線數）必須與 DeviceRegistry 中實際的裝置狀態完全一致。

**驗證需求：需求 8.2**

---

### 屬性 16：WhatsApp 白名單 CRUD round-trip

*對於任意* 電話號碼，透過 WhatsAppWhitelistManager 新增後查詢必須回傳 true，移除後查詢必須回傳 false。白名單的新增與移除操作必須互為逆操作。

**驗證需求：需求 9.8**

---

### 屬性 17：DeviceNameResolver 精確名稱匹配正確性

*對於任意* 已註冊於 DeviceRegistry 的裝置，使用該裝置的完整名稱或已註冊別名進行查詢時，DeviceNameResolver 必須回傳 `matched: true` 且 `deviceId` 與該裝置的實際 ID 一致。此屬性確保名稱解析在精確匹配情境下不會回傳錯誤的裝置。

**驗證需求：需求 10.1、10.7**

---

## 錯誤處理（Error Handling）

### 連線錯誤

| 錯誤情境 | 處理方式 |
|---|---|
| 連線逾時（> 10 秒） | 顯示逾時原因，提供重試按鈕 |
| 憑證錯誤 | 提示重新輸入密碼或配對碼 |
| 裝置不可達 | 顯示裝置離線，建議檢查網路 |
| 藍牙配對失敗 | 顯示配對失敗原因，提供重試 |

### 設定錯誤

| 錯誤情境 | 處理方式 |
|---|---|
| 設定寫入失敗 | 顯示錯誤訊息，保留原始設定值，不更新 UI |
| 設定讀取失敗 | 顯示讀取失敗提示，保留上次已知設定 |
| JSON 解析失敗 | 回傳含行號/欄號的錯誤訊息，不執行匯入 |

### IR 控制錯誤

| 錯誤情境 | 處理方式 |
|---|---|
| IRBridge 離線 | 顯示「IR 橋接器離線」，保留控制介面 |
| IRCommand 傳送失敗 | 顯示失敗原因，提供重試選項 |
| IRBridge 回應逾時 | 標記 IRBridge 為離線，觸發重連機制 |

### 健康監控錯誤

- 裝置失去回應超過 30 秒：標記為「離線」，發送通知給使用者
- HealthMonitor 定時器異常：記錄錯誤日誌，嘗試重新啟動對應裝置的監控

### NLU 錯誤

| 錯誤情境 | 處理方式 |
|---|---|
| NLUEngine 無法識別意圖 | 回覆「無法理解指令，請重新描述」，附帶範例指令提示（如「打開客廳冷氣」、「turn on living room AC」） |
| NLUEngine 識別出多個候選裝置 | 列出所有候選裝置名稱與 ID，請使用者確認選擇 |
| IntentParser 缺少必要參數 | 回覆缺少的參數名稱，請使用者補充（如「請指定溫度值」） |
| ConversationContext 無法解析代詞指代 | 回覆「無法確定您指的是哪個裝置」，請使用者明確指定裝置名稱 |

### DeviceNameResolver 錯誤

| 錯誤情境 | 處理方式 |
|---|---|
| 無匹配結果（名稱完全無法對應任何裝置） | 回傳 `matched: false`，`candidates` 為空陣列，NLUEngine 回覆「找不到名為 XXX 的裝置」並列出可用裝置清單 |
| 多個模糊匹配候選（名稱部分匹配多個裝置） | 回傳 `matched: false`，`candidates` 包含所有候選裝置及匹配分數，NLUEngine 列出候選裝置供使用者確認 |
| DeviceRegistry 不可用 | 回傳錯誤，NLUEngine 回覆「裝置資料庫暫時不可用，請稍後再試」 |

### CommandRouter 錯誤

| 錯誤情境 | 處理方式 |
|---|---|
| 無對應的 CommandHandler（action 無法路由） | 回傳 `ExecutionResult` 標示失敗，訊息為「不支援的操作類型：XXX」 |
| 目標裝置不存在或已離線 | 回傳失敗結果，訊息包含裝置狀態資訊，建議使用者檢查裝置連線 |
| CommandHandler 執行逾時 | 回傳逾時錯誤，標示為可重試 |

### WhatsApp 通訊錯誤

| 錯誤情境 | 處理方式 |
|---|---|
| WhatsApp 連線中斷 | 顯示「WhatsApp 頻道離線」提示，自動嘗試重新連線（指數退避策略，最大間隔 5 分鐘） |
| QR 碼綁定逾時 | 顯示「QR 碼已過期」，自動產生新的 QR 碼 |
| 非白名單號碼傳送指令 | 忽略指令，記錄存取嘗試日誌（包含電話號碼與時間戳） |
| WhatsApp 訊息傳送失敗 | 記錄失敗日誌，標記訊息為待重送，下次連線時重試 |

### 語音識別錯誤

| 錯誤情境 | 處理方式 |
|---|---|
| 瀏覽器不支援 Web Speech API | 顯示「您的瀏覽器不支援語音輸入」，隱藏麥克風按鈕 |
| 使用者未授權麥克風權限 | 顯示「請允許麥克風存取權限」提示 |
| 語音識別無結果（靜音或噪音） | 顯示「未偵測到語音，請重試」 |
| 語音識別網路錯誤 | 顯示「語音識別服務暫時不可用」，建議使用文字輸入 |

### 錯誤傳遞原則

- 所有非同步操作使用 `Result<T, E>` 型別回傳，避免未處理的例外
- 錯誤訊息必須包含：錯誤代碼、人類可讀描述、是否可重試
- 嚴重錯誤（如 Registry 寫入失敗）記錄至本地日誌檔

---

## 測試策略（Testing Strategy）

### 雙軌測試方法

本專案採用單元測試與屬性測試並行的策略，兩者互補：

- **單元測試**：驗證特定範例、邊界條件與錯誤情境
- **屬性測試**：驗證對所有合法輸入均成立的通用屬性

### 單元測試重點

- Scanner 的 mDNS 與 BLE 探索流程（使用 mock 網路層）
- Connector 的連線逾時與重試邏輯
- Configurator 的設定讀寫與 JSON 匯出匯入
- DeviceRegistry 的 CRUD 操作
- IRController 的指令傳送與錯誤處理
- HealthMonitor 的離線偵測邏輯
- NLUEngine 的意圖識別（中文與英文範例指令）
- IntentParser 的實體提取（裝置名稱、動作、參數）
- DeviceNameResolver 的模糊匹配（精確匹配、部分匹配、別名匹配、無匹配）
- ConversationContext 的上下文解析（代詞指代、省略語境）
- CommandRouter 的指令路由（根據 action 與裝置類型路由至正確模組）
- CommandRouter 的錯誤處理（無對應 handler、裝置離線、執行逾時）
- NLUProvider 的可插拔切換（RuleBasedNLUProvider 與 LLMNLUProvider）
- WhatsAppChannel 的白名單驗證與訊息路由
- WhatsAppWhitelistManager 的 CRUD 操作
- AccessLogStore 的日誌記錄與查詢
- SpeechRecognizer 的錯誤處理（不支援、無權限、無結果）
- ChatWorkspace 的會話管理與指令路由
- ChatSessionStore 的會話持久化（儲存、載入、刪除、追加訊息）
- Dashboard 的裝置統計計算
- BackendAPI 的 REST 端點與 WebSocket 事件處理

### 屬性測試重點

使用屬性測試函式庫（如 TypeScript 的 `fast-check`、Python 的 `hypothesis`）進行以下屬性的自動化驗證：

每個屬性測試至少執行 **100 次迭代**，以確保隨機輸入的覆蓋率。

每個屬性測試必須以以下格式標記：

> **Feature: local-device-manager, Property {編號}: {屬性描述}**

| 屬性編號 | 測試描述 | 對應需求 |
|---|---|---|
| 屬性 1 | 掃描發現的裝置必須顯示完整資訊（名稱、類型、連線方式） | 需求 1.1、1.2、1.3、7.1、7.2 |
| 屬性 2 | 連線成功後 ConnectionProfile 存入 Registry 的 round-trip | 需求 2.2、5.1、5.2 |
| 屬性 3 | 失敗情境必須提供可重試的錯誤資訊 | 需求 2.3、7.7 |
| 屬性 4 | 設定寫入後重新讀取等價性 | 需求 3.4 |
| 屬性 5 | 設定寫入失敗時原始設定值不變（不變量） | 需求 3.3 |
| 屬性 6 | JSON 設定檔序列化/反序列化 round-trip | 需求 4.1、4.3、4.4、3.5 |
| 屬性 7 | 無效 JSON 必定回傳含位置的錯誤 | 需求 4.2 |
| 屬性 8 | 刪除裝置後 Registry 不再包含該裝置 | 需求 5.3 |
| 屬性 9 | 多裝置（含 IRBridge）狀態獨立性 | 需求 6.2、7.9 |
| 屬性 10 | 批次設定結果數量與裝置數量一致 | 需求 6.3 |
| 屬性 11 | IRBridge 離線時 IRDevice 控制介面保留 | 需求 7.6 |
| 屬性 12 | DeviceIntent 序列化/反序列化 round-trip | 需求 10.9 |
| 屬性 13 | WhatsApp 白名單外的號碼指令必須被忽略 | 需求 9.5、9.6 |
| 屬性 14 | NLU 跨頻道行為一致性（ChatWorkspace 與 WhatsApp 相同輸入產生相同 DeviceIntent） | 需求 10.8、8.8 |
| 屬性 15 | Dashboard 裝置統計數據正確性 | 需求 8.2 |
| 屬性 16 | WhatsApp 白名單 CRUD round-trip | 需求 9.8 |
| 屬性 17 | DeviceNameResolver 精確名稱匹配正確性 | 需求 10.1、10.7 |

### 邊界條件測試

- 空字串 JSON 輸入
- 含特殊字元的裝置名稱
- 同時連線恰好 10 個裝置（上限邊界）
- IRBridge 管理 0 個 IRDevice 的情境
- 掃描恰好在第 60 秒發現裝置（逾時邊界）
- NLU 輸入為空字串或純空白字元
- NLU 輸入包含混合中英文（如「打開 living room 的 AC」）
- WhatsApp 白名單為空時接收指令
- ConversationContext 歷史為空時使用代詞指代
- DeviceIntent 參數值為邊界值（如溫度 0°C、100°C）
- DeviceNameResolver 查詢空字串或純空白字元
- DeviceNameResolver 查詢含特殊字元的裝置名稱
- CommandRouter 接收無 action 的 DeviceIntent
- ChatSessionStore 載入不存在的 sessionId
- ChatSessionStore 在 localStorage 容量滿時的處理
- AccessLogStore 查詢空時間範圍
- 後端 WebSocket 連線中斷後前端的重連處理

### 整合測試

- Scanner → Connector → DeviceRegistry 完整連線流程
- Configurator 匯出 → 匯入 → 驗證的端對端流程
- IRController → IRBridge → IRDevice 指令傳送流程
- HealthMonitor 偵測裝置離線並更新 DeviceRegistry 狀態
- WhatsApp 接收訊息 → 白名單驗證 → AccessLogStore 記錄 → NLUEngine 解析 → CommandRouter 路由 → 裝置控制 → 結果回傳的端對端流程
- ChatWorkspace 輸入指令 → NLUEngine 解析 → DeviceNameResolver 名稱匹配 → CommandRouter 路由 → 裝置控制 → 對話顯示結果的端對端流程
- SpeechRecognizer 語音輸入 → 文字轉換 → NLUEngine 解析的端對端流程
- WhatsApp 連線中斷 → 自動重連 → 恢復訊息處理的流程
- 前端 → BackendAPI（REST + WebSocket）→ 後端模組的端對端通訊流程
- ChatSessionStore 會話持久化 → 頁面刷新 → 會話恢復的流程
