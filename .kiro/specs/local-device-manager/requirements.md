# 需求文件

## 簡介

本功能為一套本地端智慧家庭管理應用程式，讓使用者能夠在家庭區域網路（LAN）或藍牙（BT）範圍內，快速探索、連接、設定與管理具備 WiFi 或藍牙能力的智慧家庭裝置。所有核心裝置管理操作均在本地端完成，不依賴雲端服務。

此外，App 亦支援透過紅外線（IR）橋接器控制僅具備 IR 能力的裝置。由於 IR 裝置本身無法直接連接網路，使用者可在家中部署 USB IR 適配器或智慧網關作為中介橋接器，App 透過橋接器與 IR 裝置進行通訊，保留完整的控制介面與能力。

App 的前端介面參考 OpenClaw Office 的設計風格，採用 React + Tailwind CSS 構建視覺化管理介面，包含 Dashboard 總覽頁面與 ChatWorkspace 對話式控制工作區，裝置以視覺化卡片呈現並帶有即時狀態動畫。

App 整合 WhatsApp 通訊頻道，使用者可透過 WhatsApp 傳送文字指令遠端控制家中電器，並接收執行結果回覆。WhatsApp 頻道支援 QR 碼綁定與白名單機制，確保安全性。

App 亦支援自然語言裝置控制，使用者可透過文字或語音輸入自然語言指令（支援中文與英文），由 NLUEngine 進行意圖識別與上下文理解，將自然語言轉換為具體的裝置操作指令。

## 詞彙表

- **App**：本地端裝置管理應用程式
- **Device**：具備 WiFi 或藍牙能力的智慧家庭裝置
- **Scanner**：負責掃描並探索區域網路或藍牙範圍內裝置的模組
- **Connector**：負責建立與裝置連線的模組
- **Configurator**：負責讀取與寫入裝置設定的模組
- **DeviceRegistry**：儲存已知裝置清單與狀態的本地資料庫
- **ConnectionProfile**：記錄裝置連線所需資訊的資料結構（如 IP、MAC、配對金鑰等）
- **IRDevice**：僅具備紅外線（IR）能力、無法直接連接網路的智慧家庭裝置（如冷氣、電視、風扇等）
- **IRGateway**：具備網路連線能力的智慧網關，可接收 App 指令並透過 IR 訊號控制 IRDevice
- **IRAdapter**：透過 USB 連接至區域網路內主機的 IR 硬體適配器，功能等同 IRGateway，作為 IR 橋接器使用
- **IRBridge**：IRGateway 或 IRAdapter 的統稱，泛指所有作為 IR 中介橋接器的裝置
- **IRCommand**：App 傳送給 IRBridge 以控制 IRDevice 的紅外線指令資料結構
- **ChatWorkspace**：參考 OpenClaw 設計的對話式控制工作區，支援會話切換、流式傳輸與斜杠命令，使用者可透過對話方式控制裝置
- **Dashboard**：視覺化管理介面的總覽頁面，顯示裝置統計、狀態概覽與快速導航
- **DeviceCard**：裝置清單中以視覺化卡片形式呈現的裝置元件，帶有即時狀態動畫（在線/離線/連線中）
- **WhatsAppChannel**：透過 WhatsApp Business API 或自託管網關與使用者 WhatsApp 帳號建立通訊的頻道模組
- **WhatsAppWhitelist**：記錄允許透過 WhatsApp 控制裝置的電話號碼白名單
- **NLUEngine**：自然語言理解引擎，負責將使用者的自然語言輸入（文字或語音）解析為具體的裝置操作意圖
- **IntentParser**：NLUEngine 的子模組，負責從自然語言中提取意圖（Intent）與實體（Entity），如裝置名稱、操作類型、參數值等
- **DeviceIntent**：IntentParser 解析後產生的結構化意圖物件，包含目標裝置、操作動作與參數
- **ConversationContext**：NLUEngine 維護的對話上下文，用於理解代詞指代與省略語境（如「也把那個關掉」）
- **SpeechRecognizer**：語音輸入模組，使用 Web Speech API 或類似方案將語音轉換為文字

---

## 需求

### 需求 1：裝置探索

**使用者故事：** 身為使用者，我希望 App 能自動探索區域網路與藍牙範圍內的智慧裝置，以便我不需要手動輸入裝置資訊就能找到它們。

#### 驗收標準

1. WHEN 使用者啟動掃描，THE Scanner SHALL 在區域網路上透過 mDNS/Bonjour 探索可用的 WiFi 裝置
2. WHEN 使用者啟動掃描，THE Scanner SHALL 透過 BLE Advertisement 探索藍牙範圍內的裝置
3. WHEN Scanner 探索到新裝置，THE App SHALL 在裝置清單中顯示裝置名稱、類型與連線方式（WiFi 或 BT）
4. WHEN 掃描進行中，THE Scanner SHALL 每 30 秒重新整理一次裝置清單
5. IF 掃描超過 60 秒未發現任何裝置，THEN THE Scanner SHALL 顯示「未發現裝置」提示並停止掃描

---

### 需求 2：裝置連線

**使用者故事：** 身為使用者，我希望能快速與選定的裝置建立連線，以便開始進行設定與管理。

#### 驗收標準

1. WHEN 使用者選擇一個已探索的裝置，THE Connector SHALL 在 10 秒內嘗試建立連線
2. WHEN 連線成功，THE App SHALL 將該裝置的 ConnectionProfile 儲存至 DeviceRegistry
3. IF 連線嘗試失敗，THEN THE Connector SHALL 顯示失敗原因並提供重試選項
4. WHEN 連線 WiFi 裝置需要憑證，THE Connector SHALL 提示使用者輸入 WiFi 密碼或配對碼
5. WHEN 連線藍牙裝置需要配對，THE Connector SHALL 依照標準 BT 配對流程完成配對

---

### 需求 3：裝置設定

**使用者故事：** 身為使用者，我希望能讀取並修改已連線裝置的設定，以便根據我的需求調整裝置行為。

#### 驗收標準

1. WHEN 裝置連線成功，THE Configurator SHALL 讀取並顯示裝置的可設定參數清單
2. WHEN 使用者修改設定並確認，THE Configurator SHALL 將新設定寫入裝置並在 5 秒內回報結果
3. IF 設定寫入失敗，THEN THE Configurator SHALL 顯示錯誤訊息並保留原始設定值
4. WHEN 設定寫入成功，THE Configurator SHALL 重新讀取裝置設定以驗證變更已生效（round-trip 驗證）
5. THE Configurator SHALL 支援以 JSON 格式匯出與匯入裝置設定檔

---

### 需求 4：設定檔解析與序列化

**使用者故事：** 身為開發者，我希望 App 能正確解析與序列化裝置設定檔，以便確保設定資料的完整性。

#### 驗收標準

1. WHEN 提供有效的 JSON 設定檔，THE Configurator SHALL 將其解析為裝置設定物件
2. WHEN 提供無效或格式錯誤的 JSON 設定檔，THE Configurator SHALL 回傳包含錯誤位置的描述性錯誤訊息
3. THE Configurator SHALL 將裝置設定物件格式化輸出為合法的 JSON 設定檔（pretty-print）
4. FOR ALL 有效的裝置設定物件，解析後再格式化輸出再解析，SHALL 產生等價的設定物件（round-trip 特性）

---

### 需求 5：裝置管理

**使用者故事：** 身為使用者，我希望能管理已知裝置的清單，以便追蹤家中所有智慧裝置的狀態。

#### 驗收標準

1. THE DeviceRegistry SHALL 持久化儲存所有已連線裝置的 ConnectionProfile
2. WHEN App 啟動，THE DeviceRegistry SHALL 載入並顯示所有已知裝置及其最後連線狀態
3. WHEN 使用者刪除一個裝置，THE DeviceRegistry SHALL 移除該裝置的 ConnectionProfile 並中斷現有連線
4. WHILE 裝置處於連線狀態，THE App SHALL 每 15 秒檢查一次裝置的連線狀態
5. IF 已連線裝置失去回應超過 30 秒，THEN THE App SHALL 將該裝置標記為「離線」並通知使用者

---

### 需求 6：多裝置並行管理

**使用者故事：** 身為使用者，我希望能同時管理多個裝置，以便提升操作效率。

#### 驗收標準

1. THE App SHALL 支援同時連線並管理至少 10 個裝置
2. WHILE 多個裝置同時連線，THE App SHALL 獨立維護每個裝置的連線狀態，互不影響
3. WHEN 對多個裝置批次套用相同設定，THE Configurator SHALL 依序對每個裝置執行設定並回報各自結果


---

### 需求 7：紅外線裝置控制

**使用者故事：** 身為使用者，我希望 App 能透過家中的 IR 橋接器控制僅具備紅外線能力的裝置，以便在同一個介面中統一管理所有智慧家庭裝置。

#### 驗收標準

1. WHEN 使用者啟動掃描，THE Scanner SHALL 在區域網路上探索可用的 IRBridge（包含 IRGateway 與 IRAdapter）
2. WHEN Scanner 探索到 IRBridge，THE App SHALL 在裝置清單中顯示該 IRBridge 及其所管理的 IRDevice 清單
3. WHEN 使用者選擇一個 IRDevice，THE App SHALL 顯示該裝置對應的控制介面（如電源、音量、溫度等功能按鍵）
4. WHEN 使用者在控制介面觸發指令，THE App SHALL 將對應的 IRCommand 傳送至 IRBridge，並由 IRBridge 發射 IR 訊號至 IRDevice
5. WHEN IRCommand 傳送成功，THE App SHALL 在 3 秒內回報指令已送出的狀態
6. IF IRBridge 無法連線或回應逾時，THEN THE App SHALL 顯示「IR 橋接器離線」提示，並保留控制介面供橋接器恢復後使用
7. IF IRBridge 回報 IRCommand 傳送失敗，THEN THE App SHALL 顯示失敗原因並提供重試選項
8. WHILE IRBridge 處於連線狀態，THE App SHALL 每 15 秒檢查一次 IRBridge 的連線狀態
9. THE App SHALL 支援同時連線至多個 IRBridge，並獨立維護各自的連線狀態

---

### 需求 8：OpenClaw 風格視覺化管理介面

**使用者故事：** 身為使用者，我希望 App 提供參考 OpenClaw Office 設計風格的視覺化管理介面，以便直覺地總覽與操控家中所有智慧裝置。

#### 驗收標準

1. THE App SHALL 使用 React 與 Tailwind CSS 構建前端視覺化管理介面
2. THE Dashboard SHALL 顯示裝置統計數據（總數、在線數、離線數）、裝置狀態概覽與快速導航連結
3. THE ChatWorkspace SHALL 提供對話式裝置控制介面，支援多個會話切換
4. THE ChatWorkspace SHALL 支援流式傳輸，逐步顯示回應內容而非等待完整回應
5. WHEN 裝置狀態變更，THE DeviceCard SHALL 以即時動畫反映目前狀態（在線、離線、連線中）
6. THE App SHALL 以視覺化卡片或圖標形式呈現每個裝置，卡片包含裝置名稱、類型與目前狀態
7. THE App SHALL 採用響應式設計，在桌面端與移動端裝置上均能正常顯示與操作
8. WHEN 使用者在 ChatWorkspace 輸入裝置控制指令，THE ChatWorkspace SHALL 將指令傳送至對應模組執行並在對話中顯示執行結果

---

### 需求 9：WhatsApp 整合

**使用者故事：** 身為使用者，我希望能透過 WhatsApp 傳送指令來遠端控制家中電器，以便在外出時也能管理智慧家庭裝置。

#### 驗收標準

1. THE WhatsAppChannel SHALL 支援透過 QR 碼綁定使用者的 WhatsApp 帳號
2. WHEN 綁定成功，THE App SHALL 顯示 WhatsApp 頻道已連線的狀態
3. WHEN WhatsAppChannel 接收到文字指令（如「打開客廳冷氣」或「把臥室燈調暗」），THE WhatsAppChannel SHALL 將指令轉交至 NLUEngine 進行意圖解析
4. WHEN 裝置操作執行完成，THE WhatsAppChannel SHALL 將執行結果（成功或失敗原因）回傳至使用者的 WhatsApp 對話
5. THE WhatsAppChannel SHALL 支援白名單機制，僅允許 WhatsAppWhitelist 中登記的電話號碼傳送控制指令
6. IF 未在 WhatsAppWhitelist 中登記的號碼傳送指令，THEN THE WhatsAppChannel SHALL 忽略該指令並記錄存取嘗試日誌
7. IF WhatsAppChannel 與 WhatsApp 服務的連線中斷，THEN THE App SHALL 顯示「WhatsApp 頻道離線」提示並嘗試自動重新連線
8. THE App SHALL 提供管理介面供使用者新增、移除 WhatsAppWhitelist 中的電話號碼

---

### 需求 10：自然語言裝置控制

**使用者故事：** 身為使用者，我希望能用自然語言（文字或語音）控制家中電器，以便不需要記住特定指令格式就能操作裝置。

#### 驗收標準

1. WHEN 使用者輸入自然語言文字指令，THE NLUEngine SHALL 透過 IntentParser 解析出對應的 DeviceIntent（目標裝置、操作動作、參數）
2. WHEN 使用者透過麥克風輸入語音，THE SpeechRecognizer SHALL 將語音轉換為文字後交由 NLUEngine 處理
3. THE NLUEngine SHALL 支援至少中文與英文兩種語言的意圖識別
4. WHEN NLUEngine 解析出有效的 DeviceIntent，THE App SHALL 執行對應的裝置操作並回報結果
5. THE NLUEngine SHALL 維護 ConversationContext，支援上下文理解（如「也把那個關掉」能根據上一次操作的裝置進行推斷）
6. IF NLUEngine 無法識別使用者意圖，THEN THE App SHALL 回覆「無法理解指令，請重新描述」並提供範例指令提示
7. IF NLUEngine 識別出多個可能的目標裝置，THEN THE App SHALL 列出候選裝置供使用者確認選擇
8. WHEN 使用者透過 ChatWorkspace 或 WhatsAppChannel 輸入自然語言指令，THE NLUEngine SHALL 以相同邏輯處理，確保跨頻道行為一致
9. FOR ALL 有效的 DeviceIntent 物件，將其序列化為文字描述後再解析，SHALL 產生等價的 DeviceIntent 物件（round-trip 特性）
