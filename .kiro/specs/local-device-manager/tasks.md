# 實作計畫：local-device-manager

## 概覽

依照前後端分離架構逐步實作各模組，以 TypeScript 撰寫。後端採用 Node.js + Express/Fastify，前端採用 React + Tailwind CSS + React Router，採用 `fast-check` 進行屬性測試。實作順序為：專案初始化與核心型別 → 後端 API 骨架 → 資料層 → 核心業務模組 → NLUEngine（含 DeviceNameResolver、NLUProvider）→ CommandRouter → WhatsAppChannel（含 AccessLogStore）→ 整合串接 → UI 層（含 ChatSessionStore、前端路由、Settings 頁面）。

---

## 任務清單

- [x] 1. 建立專案結構與核心型別定義
  - 初始化前後端專案結構：後端（Node.js + Express/Fastify + TypeScript），前端（React + TypeScript + Tailwind CSS）
  - 安裝核心依賴：後端（express 或 fastify、ws、typescript），前端（react、react-dom、react-router-dom、typescript、tailwindcss）
  - 安裝測試依賴（Jest + fast-check）
  - 設定 TypeScript 編譯設定（前後端各自的 `tsconfig.json`）
  - 建立目錄結構：後端（`server/src/types`、`server/src/modules`、`server/src/registry`、`server/src/api`），前端（`client/src/types`、`client/src/components`、`client/src/pages`、`client/src/stores`）
  - 定義所有共用介面與型別：`DiscoveredDevice`、`ConnectionProfile`、`DeviceConfig`、`ConfigParameter`、`IRDevice`、`IRBridgeProfile`、`IRCommand`、`IRCommandResult`、`ControlInterface`、`ControlButton`、`Credentials`、`ConnectionResult`、`ConnectionError`、`WriteResult`、`ParseError`、`BatchResult`、`Result<T,E>`、`DeviceStatus`、`DeviceType`、`DeviceIntent`、`NLUResult`、`NLUError`、`Entity`、`SpeechError`、`ConversationContext`、`ConversationTurn`、`WhatsAppMessage`、`WhatsAppConnectionStatus`、`WhitelistEntry`、`ChatSession`、`ChatMessage`、`ExecutionResult`、`ResolveResult`、`CommandHandler`、`AccessLog`
  - 定義前後端通訊型別：REST API 請求/回應型別、WebSocket 事件型別
  - _需求：1.1、1.2、1.3、2.1、3.1、4.1、5.1、7.1、8.1、9.1、10.1_

- [x] 2. 建立後端 API 服務骨架
  - [x] 2.1 初始化後端 Express/Fastify 服務
    - 建立 HTTP 伺服器與 WebSocket 伺服器
    - 設定 CORS、JSON body parser、錯誤處理中介層
    - _需求：8.1_

  - [x] 2.2 定義 REST API 路由與 WebSocket 事件
    - 註冊所有 REST API 端點骨架（Scanner、Connector、Configurator、DeviceRegistry、IRController、WhatsApp、NLU、CommandRouter、AccessLog）
    - 定義 WebSocket 事件類型（`device:discovered`、`device:status_changed`、`device:offline`、`scan:timeout`、`whatsapp:qr_ready`、`whatsapp:connected`、`whatsapp:disconnected`、`chat:stream_chunk`）
    - 各端點暫時回傳 stub 回應，後續任務逐步接入實際模組
    - _需求：8.1、8.8_

- [x] 3. 實作 DeviceRegistry 模組
  - [x] 3.1 實作 DeviceRegistry（本地 JSON 持久化）
    - 實作 `save`、`load`、`loadAll`、`delete`、`updateStatus` 方法
    - 使用本地 JSON 檔案儲存，格式符合設計文件中的持久化結構
    - `delete` 方法須回傳被刪除裝置的 ConnectionProfile，供上層串接斷線與停止監控
    - _需求：5.1、5.2、5.3_

  - [ ]* 3.2 撰寫屬性測試：連線成功後 ConnectionProfile 可從 Registry 查詢
    - **屬性 2：連線成功後 ConnectionProfile 必須可從 Registry 查詢**
    - **驗證需求：2.2、5.1、5.2**

  - [ ]* 3.3 撰寫屬性測試：刪除裝置後 Registry 不再包含該裝置
    - **屬性 8：刪除裝置後 Registry 不再包含該裝置**
    - **驗證需求：5.3**

  - [ ]* 3.4 撰寫 DeviceRegistry 單元測試
    - 測試 CRUD 操作、狀態更新、App 啟動時載入所有已知裝置
    - _需求：5.1、5.2、5.3_

- [x] 4. 實作 Scanner 模組
  - [x] 4.1 實作 Scanner（mDNS/BLE/IRBridge 探索）
    - 實作 `startScan`、`stopScan`、`onDeviceDiscovered`、`onScanTimeout`
    - 支援 mDNS/Bonjour（WiFi）、BLE Advertisement、IRBridge（mDNS）三種探索方式
    - 實作 30 秒自動重新整理與 60 秒逾時停止邏輯
    - 接入後端 API 路由（`POST /api/scan/start`、`POST /api/scan/stop`、`GET /api/scan/devices`）
    - 透過 WebSocket 推送 `device:discovered` 與 `scan:timeout` 事件
    - _需求：1.1、1.2、1.3、1.4、1.5、7.1、7.2_

  - [ ]* 4.2 撰寫屬性測試：掃描發現的裝置必須顯示完整資訊
    - **屬性 1：掃描發現的裝置必須顯示完整資訊（名稱、類型、連線方式）**
    - **驗證需求：1.1、1.2、1.3、7.1、7.2**

  - [ ]* 4.3 撰寫 Scanner 單元測試
    - 使用 mock 網路層測試 mDNS 與 BLE 探索流程、逾時邏輯、IRBridge 探索
    - _需求：1.1、1.2、1.4、1.5、7.1_

- [x] 5. 實作 Connector 模組
  - [x] 5.1 實作 Connector（WiFi/BT/IRBridge 連線與憑證處理）
    - 實作 `connect`、`disconnect`、`onCredentialsRequired`
    - 處理 10 秒連線逾時、WiFi 密碼/配對碼輸入、BT 標準配對流程
    - 支援 IRBridge 連線（透過 HTTP/WebSocket 建立連線），統一納入 Connector 管理
    - 連線成功後呼叫 DeviceRegistry 儲存 ConnectionProfile
    - 使用 `Result<T,E>` 回傳，錯誤包含 `code`、`message`、`retryable`
    - 接入後端 API 路由（`POST /api/devices/:id/connect`、`POST /api/devices/:id/disconnect`）
    - _需求：2.1、2.2、2.3、2.4、2.5、7.1_

  - [ ]* 5.2 撰寫屬性測試：連線或指令失敗必須提供可重試的錯誤資訊
    - **屬性 3：失敗情境必須提供可重試的錯誤資訊**
    - **驗證需求：2.3、7.7**

  - [ ]* 5.3 撰寫 Connector 單元測試
    - 測試連線逾時、重試邏輯、憑證錯誤、藍牙配對失敗、IRBridge 連線情境
    - _需求：2.1、2.3、2.4、2.5、7.1_

- [x] 6. 實作 Configurator 模組
  - [x] 6.1 實作 Configurator（設定讀寫與 JSON 匯出匯入）
    - 實作 `readConfig`、`writeConfig`、`exportConfig`、`importConfig`、`parseConfig`、`serializeConfig`、`batchWriteConfig`
    - `writeConfig` 成功後執行 round-trip 驗證（重新讀取並比對），須在 5 秒內回報結果（超時視為失敗）
    - `parseConfig` 失敗時回傳含行號/欄號的 `ParseError`，不拋出例外
    - `serializeConfig` 輸出 pretty-print JSON
    - 接入後端 API 路由（`GET/PUT /api/devices/:id/config`、`GET /api/devices/:id/config/export`、`POST /api/devices/:id/config/import`）
    - _需求：3.1、3.2、3.3、3.4、3.5、4.1、4.2、4.3、4.4、6.3_

  - [ ]* 6.2 撰寫屬性測試：設定寫入後重新讀取等價性
    - **屬性 4：設定寫入後重新讀取必須等價（round-trip）**
    - **驗證需求：3.4**

  - [ ]* 6.3 撰寫屬性測試：設定寫入失敗時原始設定值不變
    - **屬性 5：設定寫入失敗時原始設定值必須保持不變**
    - **驗證需求：3.3**

  - [ ]* 6.4 撰寫屬性測試：JSON 設定檔序列化/反序列化 round-trip
    - **屬性 6：JSON 設定檔序列化/反序列化 round-trip**
    - **驗證需求：4.1、4.3、4.4、3.5**

  - [ ]* 6.5 撰寫屬性測試：無效 JSON 必定回傳含位置的錯誤
    - **屬性 7：無效 JSON 解析必須回傳含位置的錯誤**
    - **驗證需求：4.2**

  - [ ]* 6.6 撰寫屬性測試：批次設定結果數量與裝置數量一致
    - **屬性 10：批次設定結果數量與裝置數量一致**
    - **驗證需求：6.3**

  - [ ]* 6.7 撰寫 Configurator 單元測試
    - 測試設定讀寫、JSON 匯出匯入、無效 JSON 錯誤回傳、批次設定、5 秒超時處理
    - _需求：3.1、3.2、3.3、3.4、3.5、4.1、4.2、4.3、4.4_

- [x] 7. 檢查點 — 確認核心模組測試通過
  - 確認所有測試通過，如有問題請向使用者確認。

- [x] 8. 實作 IRController 模組
  - [x] 8.1 實作 IRController（IRBridge 指令傳送）
    - 實作 `sendCommand`、`listIRDevices`、`getControlInterface`
    - 透過已建立的 IRBridge 連線（由 Connector 管理）傳送指令
    - `sendCommand` 須在 3 秒內回報結果（超時視為失敗），回傳含失敗原因的 `IRCommandResult`，標示可重試
    - IRBridge 離線時保留 `ControlInterface`，不清空按鈕清單
    - 接入後端 API 路由（`POST /api/ir/:bridgeId/command`、`GET /api/ir/:bridgeId/devices`）
    - _需求：7.3、7.4、7.5、7.6、7.7_

  - [ ]* 8.2 撰寫屬性測試：IRBridge 離線時 IRDevice 控制介面必須保留
    - **屬性 11：IRBridge 離線時 IRDevice 控制介面必須保留**
    - **驗證需求：7.6**

  - [ ]* 8.3 撰寫 IRController 單元測試
    - 測試指令傳送成功/失敗、3 秒超時處理、IRBridge 離線處理、逾時重連
    - _需求：7.4、7.5、7.6、7.7_

- [x] 9. 實作 HealthMonitor 模組
  - [x] 9.1 實作 HealthMonitor（裝置心跳檢查）
    - 實作 `startMonitoring`、`stopMonitoring`、`onDeviceOffline`
    - 使用定時器池對每個裝置獨立維護心跳，預設每 15 秒檢查一次
    - 裝置失去回應超過 30 秒時標記為「離線」並觸發回呼
    - 定時器異常時記錄錯誤日誌並嘗試重新啟動對應裝置的監控
    - 透過 WebSocket 推送 `device:offline` 與 `device:status_changed` 事件
    - _需求：5.4、5.5、7.8_

  - [x] 9.2 實作並行連線上限管理
    - 實作連線池或並行控制邏輯，確保同時連線裝置數量不超過上限（預設 10 個）
    - 當達到上限時，新連線請求須排隊或回傳明確錯誤
    - _需求：6.1_

  - [ ]* 9.3 撰寫屬性測試：多裝置（含 IRBridge）狀態獨立性
    - **屬性 9：多裝置（含 IRBridge）連線狀態互相獨立**
    - **驗證需求：6.2、7.9**

  - [ ]* 9.4 撰寫 HealthMonitor 單元測試
    - 測試離線偵測邏輯、多裝置獨立狀態、定時器異常處理、連線上限管理
    - _需求：5.4、5.5、6.1、6.2、7.8、7.9_

- [x] 10. 整合串接核心模組
  - [x] 10.1 串接 Scanner → Connector → DeviceRegistry 完整連線流程
    - 實作掃描發現裝置後觸發連線、連線成功後寫入 Registry 的完整流程
    - 包含 IRBridge 的探索與連線串接
    - _需求：1.1、1.2、2.1、2.2、5.1、7.1_

  - [x] 10.2 串接 Configurator 匯出 → 匯入 → 驗證端對端流程
    - 實作設定匯出、匯入、round-trip 驗證的完整流程
    - _需求：3.4、3.5、4.1、4.3、4.4_

  - [x] 10.3 串接 IRController → IRBridge → IRDevice 指令傳送流程
    - 實作從 API 觸發指令到 IRBridge 發射 IR 訊號的完整流程
    - _需求：7.3、7.4、7.5_

  - [x] 10.4 串接 HealthMonitor → DeviceRegistry 狀態更新流程
    - 實作裝置離線偵測後更新 DeviceRegistry 狀態並透過 WebSocket 通知前端的流程
    - _需求：5.4、5.5、6.2_

  - [x] 10.5 串接 DeviceRegistry 刪除 → Connector 斷線 → HealthMonitor 停止監控
    - 實作刪除裝置時的完整清理流程：從 Registry 移除 → 呼叫 Connector.disconnect() 中斷連線 → 呼叫 HealthMonitor.stopMonitoring() 停止心跳檢查
    - _需求：5.3_

  - [ ]* 10.6 撰寫核心模組整合測試
    - 測試上述五條端對端流程
    - _需求：1.1、2.2、3.4、5.1、5.3、7.4_

- [x] 11. 檢查點 — 確認核心模組整合測試通過
  - 確認所有測試通過，如有問題請向使用者確認。

- [x] 12. 實作 NLUEngine 模組
  - [x] 12.1 實作 IntentParser（意圖識別與實體提取）
    - 實作 `extractIntent`、`extractEntities` 方法
    - 支援中文與英文兩種語言的意圖識別
    - 提取裝置名稱（device_name）、操作動作（action）、參數值（parameter）、位置（location）等實體
    - 處理混合中英文輸入（如「打開 living room 的 AC」）
    - _需求：10.1、10.3_

  - [x] 12.2 實作 DeviceNameResolver（名稱模糊匹配）
    - 實作 `resolve`、`registerAlias`、`listAliases` 方法
    - 支援精確匹配（完整名稱）、部分匹配（子字串）、別名匹配
    - 模糊匹配邏輯：計算匹配分數，回傳 `ResolveResult`（含 `matched`、`deviceId`、`candidates`）
    - 依賴 DeviceRegistry 查詢裝置清單
    - 別名持久化儲存至本地 JSON
    - _需求：10.1、10.7_

  - [ ]* 12.3 撰寫屬性測試：DeviceNameResolver 精確名稱匹配正確性
    - **屬性 17：DeviceNameResolver 精確名稱匹配正確性**
    - **驗證需求：10.1、10.7**

  - [x] 12.4 實作 NLUProvider 可插拔架構
    - 定義 `NLUProvider` 介面（`parse`、`getName`）
    - 實作 `RuleBasedNLUProvider`（預設）：規則引擎 + 關鍵詞匹配，支援中英文常見指令模式
    - 實作 `LLMNLUProvider` 骨架（可選）：定義介面與 stub 實作，預留 Ollama/OpenAI 整合點
    - NLUEngine 透過 NLUProvider 介面呼叫，可在設定中切換實作
    - _需求：10.1、10.3_

  - [x] 12.5 實作 ConversationContext（上下文維護）
    - 實作對話歷史管理，維護最近 10 輪對話記錄
    - 支援代詞指代解析（如「也把那個關掉」根據上一次操作的裝置進行推斷）
    - 支援省略語境理解（如「調到 26 度」根據上下文推斷目標裝置）
    - 實作 `resetContext` 方法清除指定 session 的上下文
    - _需求：10.5_

  - [x] 12.6 實作 SpeechRecognizer（語音轉文字）
    - 使用 Web Speech API 實作語音識別（前端模組）
    - 實作 `startListening`、`stopListening`、`onResult`、`onError`、`isSupported` 方法
    - 處理瀏覽器不支援（not_supported）、使用者未授權麥克風（no_permission）、無語音結果（no_speech）、網路錯誤（network_error）等錯誤情境
    - _需求：10.2_

  - [x] 12.7 實作 NLUEngine 主模組
    - 整合 IntentParser + DeviceNameResolver + ConversationContext + NLUProvider
    - 實作 `parse(input, context?)` 方法：文字輸入 → NLUProvider 解析 → DeviceNameResolver 名稱匹配 → 回傳 NLUResult
    - 實作 `parseFromSpeech(audioStream)` 方法：語音輸入 → 文字轉換 → 意圖解析
    - 實作 `getSupportedLanguages()` 回傳 `['zh', 'en']`
    - 無法識別意圖時回傳 `unrecognized_intent` 錯誤碼與範例指令提示
    - 識別出多個候選裝置時回傳 `ambiguous_device` 錯誤碼與候選清單
    - 缺少必要參數時回傳 `missing_parameter` 錯誤碼
    - 接入後端 API 路由（`POST /api/nlu/parse`）
    - _需求：10.1、10.2、10.3、10.4、10.6、10.7_

  - [ ]* 12.8 撰寫屬性測試：DeviceIntent 序列化/反序列化 round-trip
    - **屬性 12：DeviceIntent 序列化/反序列化 round-trip**
    - **驗證需求：10.9**

  - [ ]* 12.9 撰寫屬性測試：NLU 跨頻道行為一致性
    - **屬性 14：NLU 跨頻道行為一致性（ChatWorkspace 與 WhatsApp 相同輸入產生相同 DeviceIntent）**
    - **驗證需求：10.8、8.8**

  - [ ]* 12.10 撰寫 NLUEngine 單元測試
    - 測試 IntentParser 的中文與英文意圖識別（範例指令）
    - 測試 IntentParser 的實體提取（裝置名稱、動作、參數）
    - 測試 DeviceNameResolver 的模糊匹配（精確匹配、部分匹配、別名匹配、無匹配）
    - 測試 ConversationContext 的代詞指代解析與省略語境理解
    - 測試 SpeechRecognizer 的錯誤處理（不支援、無權限、無結果）
    - 測試 NLUProvider 的可插拔切換（RuleBasedNLUProvider 與 LLMNLUProvider）
    - 測試 NLU 輸入為空字串或純空白字元的邊界條件
    - 測試混合中英文輸入的處理
    - _需求：10.1、10.2、10.3、10.5、10.6、10.7_

- [x] 13. 實作 CommandRouter 模組
  - [x] 13.1 實作 CommandRouter（統一指令路由）
    - 實作 `execute(intent)` 方法：根據 DeviceIntent 的 action 與目標裝置類型路由至對應執行模組
    - 實作 `registerHandler(actionPattern, handler)` 方法：支援動態註冊 CommandHandler
    - _需求：10.4_

  - [x] 13.2 註冊預設 CommandHandler
    - 註冊 `power_on` / `power_off` handler → 根據裝置類型路由至 Connector（WiFi/BT 裝置）或 IRController（IR 裝置）
    - 註冊 `set_temperature` / `set_volume` 等參數設定 handler → 路由至 Configurator 或 IRController
    - 註冊 `connect` / `disconnect` handler → 路由至 Connector
    - 處理無對應 handler、目標裝置不存在或已離線、執行逾時等錯誤情境
    - 接入後端 API 路由（`POST /api/command/execute`）
    - _需求：10.4_

  - [ ]* 13.3 撰寫 CommandRouter 單元測試
    - 測試指令路由（根據 action 與裝置類型路由至正確模組）
    - 測試錯誤處理（無對應 handler、裝置離線、執行逾時）
    - 測試動態註冊自訂 CommandHandler
    - 測試接收無 action 的 DeviceIntent 邊界條件
    - _需求：10.4_

- [x] 14. 實作 WhatsAppChannel 模組
  - [x] 14.1 實作 WhatsAppChannel（QR 碼綁定、訊息收發、自動重連）
    - 實作 `initialize`、`getQRCode`、`onQRCodeReady`、`onConnected`、`onDisconnected`、`sendMessage`、`onMessageReceived`、`getConnectionStatus`、`reconnect` 方法
    - 使用 Baileys 或類似自託管方案建立 WhatsApp 通訊頻道
    - 實作指數退避重連策略（最大間隔 5 分鐘）
    - QR 碼綁定逾時時自動產生新的 QR 碼
    - 訊息傳送失敗時記錄失敗日誌，標記為待重送
    - 接入後端 API 路由（`GET /api/whatsapp/status`、`GET /api/whatsapp/qr`）
    - 透過 WebSocket 推送 `whatsapp:qr_ready`、`whatsapp:connected`、`whatsapp:disconnected` 事件
    - _需求：9.1、9.2、9.7_

  - [x] 14.2 實作 WhatsAppWhitelistManager（白名單 CRUD）
    - 實作 `addNumber`、`removeNumber`、`isWhitelisted`、`listNumbers` 方法
    - 白名單持久化儲存至本地（JSON 檔案）
    - 電話號碼使用國際格式（如 `+886912345678`）
    - 接入後端 API 路由（`POST/DELETE/GET /api/whatsapp/whitelist`）
    - _需求：9.5、9.6、9.8_

  - [x] 14.3 實作 AccessLogStore（存取日誌）
    - 實作 `log`、`query`、`clear` 方法
    - 持久化儲存至本地 JSON 檔案
    - 支援按時間範圍、電話號碼篩選查詢
    - 接入後端 API 路由（`GET /api/access-logs`）
    - _需求：9.6_

  - [x] 14.4 串接 WhatsAppChannel → 白名單驗證 → AccessLogStore → NLUEngine → CommandRouter → 裝置控制
    - 接收 WhatsApp 訊息後先驗證白名單
    - 白名單內的號碼：將訊息內容轉交 NLUEngine 解析 → CommandRouter 路由執行 → 回傳結果至 WhatsApp 對話
    - 白名單外的號碼：忽略指令，透過 AccessLogStore 記錄存取嘗試日誌（包含電話號碼、訊息內容與時間戳）
    - _需求：9.3、9.4、9.5、9.6_

  - [ ]* 14.5 撰寫屬性測試：白名單外號碼指令被忽略
    - **屬性 13：WhatsApp 白名單外的號碼指令必須被忽略**
    - **驗證需求：9.5、9.6**

  - [ ]* 14.6 撰寫屬性測試：白名單 CRUD round-trip
    - **屬性 16：WhatsApp 白名單 CRUD round-trip**
    - **驗證需求：9.8**

  - [ ]* 14.7 撰寫 WhatsAppChannel 單元測試
    - 測試 QR 碼綁定流程、訊息收發、指數退避重連策略
    - 測試 WhatsAppWhitelistManager 的 CRUD 操作
    - 測試 AccessLogStore 的日誌記錄、查詢與清除
    - 測試白名單為空時接收指令的邊界條件
    - 測試 AccessLogStore 查詢空時間範圍的邊界條件
    - _需求：9.1、9.2、9.5、9.6、9.7、9.8_

- [x] 15. 檢查點 — 確認 NLUEngine、CommandRouter 與 WhatsAppChannel 測試通過
  - 確認所有測試通過，如有問題請向使用者確認。

- [x] 16. 整合串接新模組端對端流程
  - [x] 16.1 串接 WhatsApp → NLU → CommandRouter → 裝置控制 → 結果回傳的端對端流程
    - 實作 WhatsApp 接收訊息 → 白名單驗證 → AccessLogStore 記錄 → NLUEngine 解析 → DeviceNameResolver 名稱匹配 → CommandRouter 路由 → Connector/IRController 執行裝置操作 → 結果回傳至 WhatsApp 對話的完整流程
    - _需求：9.3、9.4、9.5、10.1、10.4、10.8_

  - [x] 16.2 串接 ChatWorkspace → NLU → CommandRouter → 裝置控制 → 對話顯示結果的端對端流程
    - 實作前端 ChatWorkspace 輸入指令 → 透過 REST API 傳送至後端 → NLUEngine 解析 → DeviceNameResolver 名稱匹配 → CommandRouter 路由 → 裝置操作執行 → 透過 WebSocket 流式回傳結果至前端對話的完整流程
    - _需求：8.3、8.4、8.8、10.1、10.4、10.8_

  - [x] 16.3 串接 SpeechRecognizer → NLU → CommandRouter → 裝置控制的端對端流程
    - 實作前端語音輸入 → SpeechRecognizer 文字轉換 → 透過 REST API 傳送至後端 → NLUEngine 解析 → CommandRouter 路由 → 裝置操作執行的完整流程
    - _需求：10.2、10.4_

  - [x] 16.4 串接 WhatsApp 連線中斷 → 自動重連 → 恢復訊息處理的流程
    - 實作 WhatsApp 連線中斷偵測 → 指數退避重連 → 重連成功後恢復訊息接收與處理的完整流程
    - _需求：9.7_

  - [x] 16.5 串接前端 → BackendAPI → 後端模組的端對端通訊
    - 驗證前端透過 REST API 呼叫後端各模組（Scanner、Connector、Configurator、IRController、DeviceRegistry、WhatsApp、NLU、CommandRouter）的完整通訊流程
    - 驗證 WebSocket 事件推送（裝置狀態變更、掃描發現、WhatsApp 事件、聊天流式傳輸）從後端正確傳遞至前端
    - _需求：8.1、8.8_

  - [ ]* 16.6 撰寫新模組整合測試
    - 測試上述五條端對端流程
    - _需求：8.8、9.3、9.4、9.7、10.1、10.2、10.4、10.8_

- [x] 17. 檢查點 — 確認所有整合測試通過
  - 確認所有測試通過，如有問題請向使用者確認。

- [x] 18. 實作 UI 層
  - [x] 18.1 設定前端路由配置（React Router）
    - 安裝並設定 react-router-dom
    - 定義所有頁面路由：`/`（Dashboard）、`/devices`（裝置清單）、`/devices/:id/config`（裝置設定）、`/devices/:id/ir`（IR 控制）、`/chat`（ChatWorkspace）、`/whatsapp`（WhatsApp 管理）、`/settings`（設定頁面）
    - 實作導航列元件與路由切換邏輯
    - _需求：8.1_

  - [x] 18.2 實作 ChatSessionStore（會話持久化）
    - 實作 `saveSession`、`loadSession`、`loadAllSessions`、`deleteSession`、`appendMessage` 方法
    - 使用瀏覽器端 localStorage 或 IndexedDB 儲存
    - 確保頁面刷新後會話記錄不遺失
    - 處理 localStorage 容量滿時的邊界條件
    - _需求：8.3_

  - [x] 18.3 實作 Dashboard 總覽頁面
    - 使用 React + Tailwind CSS 構建，參考 OpenClaw Office 設計風格
    - 顯示裝置統計數據（裝置總數、在線數、離線數）
    - 顯示裝置狀態概覽（各裝置目前狀態的摘要視圖）
    - 提供快速導航連結（跳轉至裝置清單、ChatWorkspace、WhatsApp 管理等頁面）
    - 透過 REST API 從後端取得裝置資料，透過 WebSocket 接收即時狀態更新
    - 採用響應式設計，桌面端與移動端均能正常顯示
    - _需求：8.1、8.2、8.7_

  - [x] 18.4 實作 DeviceCard 視覺化卡片元件
    - 以視覺化卡片形式呈現每個裝置，卡片包含裝置名稱、類型與目前狀態
    - 實作即時狀態動畫（在線 / 離線 / 連線中三種狀態的視覺切換）
    - 支援 IRBridge 及其 IRDevice 的卡片展示
    - _需求：8.5、8.6_

  - [x] 18.5 實作裝置清單介面
    - 顯示所有已知裝置及其狀態，使用 DeviceCard 元件渲染
    - 支援啟動掃描、選擇裝置連線、刪除裝置
    - 透過 REST API 操作後端 Scanner、Connector、DeviceRegistry
    - _需求：1.3、5.2、5.3_

  - [x] 18.6 實作掃描進度與狀態提示 UI
    - 顯示掃描進行中的進度指示器、30 秒重新整理倒數
    - 掃描超過 60 秒未發現裝置時顯示「未發現裝置」提示
    - 透過 WebSocket 接收 `device:discovered` 與 `scan:timeout` 事件
    - _需求：1.4、1.5_

  - [x] 18.7 實作裝置設定介面
    - 顯示可設定參數清單，支援修改並寫入設定、JSON 匯出匯入
    - 透過 REST API 操作後端 Configurator
    - _需求：3.1、3.2、3.5_

  - [x] 18.8 實作 IR 裝置控制介面
    - 顯示 IRBridge 及其 IRDevice 清單，提供控制按鍵介面
    - IRBridge 離線時顯示「IR 橋接器離線」提示，保留控制介面
    - 透過 REST API 操作後端 IRController
    - _需求：7.2、7.3、7.6_

  - [x] 18.9 實作 ChatWorkspace 對話式控制介面
    - 參考 OpenClaw Office 設計風格構建對話式工作區
    - 整合 ChatSessionStore，支援多個會話的建立、切換與刪除
    - 頁面刷新後自動從 ChatSessionStore 恢復會話記錄
    - 支援流式傳輸（透過 WebSocket 接收 `chat:stream_chunk` 事件），逐步顯示回應內容
    - 使用者輸入指令後透過 REST API 傳送至後端 NLUEngine 解析並經 CommandRouter 執行裝置操作，在對話中顯示執行結果
    - 顯示 DeviceIntent 解析結果與裝置操作回饋
    - _需求：8.3、8.4、8.8_

  - [x] 18.10 實作語音輸入按鈕與麥克風權限處理
    - 在 ChatWorkspace 中加入麥克風按鈕，點擊後啟動 SpeechRecognizer
    - 瀏覽器不支援 Web Speech API 時隱藏麥克風按鈕
    - 使用者未授權麥克風權限時顯示提示訊息
    - 語音識別無結果時顯示「未偵測到語音，請重試」
    - _需求：10.2_

  - [x] 18.11 實作 WhatsApp 管理介面
    - 顯示 WhatsApp 頻道連線狀態（connected / disconnected / connecting / qr_pending）
    - 提供 QR 碼綁定介面（顯示 QR 碼圖片，綁定成功後切換為已連線狀態）
    - 提供白名單管理介面（新增、移除電話號碼，顯示白名單清單）
    - WhatsApp 頻道離線時顯示「WhatsApp 頻道離線」提示
    - 透過 REST API 操作後端 WhatsAppChannel，透過 WebSocket 接收即時狀態事件
    - _需求：9.1、9.2、9.7、9.8_

  - [x] 18.12 實作 Settings 設定頁面
    - 提供 NLUProvider 切換設定（RuleBasedNLUProvider / LLMNLUProvider）
    - 提供 LLM 連線設定（Ollama 本地端點 / OpenAI API Key）
    - 提供 HealthMonitor 參數設定（心跳間隔、離線閾值）
    - 提供並行連線上限設定
    - _需求：10.1_

  - [x] 18.13 實作離線通知與狀態提示 UI
    - 裝置離線時顯示通知提示（toast / banner）
    - 連線失敗時顯示失敗原因與重試按鈕
    - 後端 WebSocket 連線中斷時顯示提示並嘗試重連
    - _需求：5.5、2.3、7.7_

  - [x]* 18.14 撰寫屬性測試：Dashboard 統計數據正確性
    - **屬性 15：Dashboard 裝置統計數據正確性**
    - **驗證需求：8.2**

  - [x]* 18.15 撰寫 UI 層單元測試
    - 測試 Dashboard 統計計算邏輯
    - 測試 ChatWorkspace 會話管理與指令路由
    - 測試 ChatSessionStore 的會話持久化（儲存、載入、刪除、追加訊息、容量滿處理）
    - 測試 ChatSessionStore 會話持久化 → 頁面刷新 → 會話恢復的流程
    - 測試 DeviceCard 狀態動畫切換邏輯
    - 測試前端路由切換邏輯
    - _需求：8.2、8.3、8.5_

- [x] 19. 最終檢查點 — 確認所有測試通過
  - 確認所有測試通過，如有問題請向使用者確認。

---

## 備註

- 標記 `*` 的子任務為選填，可跳過以加速 MVP 開發
- 每個任務均對應具體需求條款，確保可追溯性
- 屬性測試每項至少執行 100 次迭代，標記格式：`Feature: local-device-manager, Property {編號}: {屬性描述}`
- 所有非同步操作使用 `Result<T, E>` 型別回傳，避免未處理的例外
- 後端採用 Node.js + Express/Fastify，前端採用 React + Tailwind CSS + React Router
- 前後端透過 REST API（請求-回應）與 WebSocket（即時事件推送）通訊
- WhatsApp 整合使用 Baileys 或類似自託管方案，不依賴雲端服務
- NLUEngine 採用可插拔架構（RuleBasedNLUProvider 預設 + LLMNLUProvider 可選），支援中文與英文
- DeviceNameResolver 支援精確匹配、部分匹配與別名匹配
- CommandRouter 統一指令路由，支援動態註冊 CommandHandler
- ChatSessionStore 使用瀏覽器端 localStorage/IndexedDB 持久化會話記錄
- AccessLogStore 使用本地 JSON 持久化存取日誌
- 語音輸入使用 Web Speech API（前端瀏覽器）
