// ============================================================
// Core Shared Types — local-device-manager
// ============================================================

// --------------- Generic Result Type ---------------

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

// --------------- Device Enums ---------------

export type DeviceType =
  | 'smart_plug'
  | 'light'
  | 'thermostat'
  | 'ir_gateway'
  | 'ir_adapter'
  | 'unknown';

export type DeviceStatus = 'connected' | 'disconnected' | 'offline' | 'connecting';

// --------------- Scanner ---------------

export interface DiscoveredDevice {
  id: string;
  name: string;
  type: DeviceType;
  connectionMethod: 'WiFi' | 'BT' | 'IRBridge';
  address: string; // IP or MAC
  metadata: Record<string, unknown>;
}

// --------------- Connection ---------------

export interface Credentials {
  password?: string;
  pairingCode?: string;
  pairingKey?: string;
}

export interface ConnectionError {
  code: string;
  message: string;
  retryable: boolean;
}

export interface ConnectionProfile {
  id: string;
  name: string;
  type: DeviceType;
  connectionMethod: 'WiFi' | 'BT' | 'IRBridge';
  address: string;
  port?: number;
  macAddress?: string;
  pairingKey?: string;
  lastConnectedAt?: Date;
  status: DeviceStatus;
  metadata: Record<string, unknown>;
}

export interface ConnectionResult {
  success: boolean;
  profile?: ConnectionProfile;
  error?: ConnectionError;
}

// --------------- Configuration ---------------

export interface ConfigParameter {
  key: string;
  value: string | number | boolean;
  type: 'string' | 'number' | 'boolean';
  label?: string;
  writable: boolean;
}

export interface DeviceConfig {
  deviceId: string;
  parameters: ConfigParameter[];
  version?: string;
  updatedAt?: string; // ISO 8601
}

export interface WriteResult {
  success: boolean;
  verifiedConfig?: DeviceConfig;
  error?: string;
}

export interface ParseError {
  message: string;
  line?: number;
  column?: number;
  position?: number;
}

export interface BatchResult {
  results: Array<{ deviceId: string; success: boolean; error?: string }>;
}

// --------------- IR Control ---------------

export interface IRCommand {
  deviceId: string;
  action: string; // e.g. 'power', 'volume_up', 'temperature_set'
  value?: number | string;
  protocol?: string; // e.g. 'NEC', 'Sony', 'RC5'
  rawCode?: string;
}

export interface IRCommandResult {
  success: boolean;
  sentAt?: Date;
  error?: string;
}

export interface ControlButton {
  id: string;
  label: string;
  action: string;
  icon?: string;
}

export interface ControlInterface {
  buttons: ControlButton[];
}

export interface IRDevice {
  id: string;
  name: string;
  category: 'air_conditioner' | 'tv' | 'fan' | 'other';
  bridgeId: string;
  controlInterface: ControlInterface;
  protocol?: string;
}

export interface IRBridgeProfile extends ConnectionProfile {
  bridgeType: 'IRGateway' | 'IRAdapter';
  managedDevices: IRDevice[];
  firmwareVersion?: string;
}

// --------------- NLU ---------------

export interface Entity {
  type: 'device_name' | 'action' | 'parameter' | 'location';
  value: string;
  startIndex: number;
  endIndex: number;
}

export interface DeviceIntent {
  targetDeviceId: string;
  targetDeviceName: string;
  action: string;
  parameters: Record<string, string | number | boolean>;
  sourceLanguage: 'zh' | 'en';
  rawInput: string;
  confidence: number;
}

export interface NLUError {
  code: 'unrecognized_intent' | 'ambiguous_device' | 'missing_parameter';
  message: string;
  suggestions?: string[];
}

export interface NLUResult {
  intent: DeviceIntent | null;
  confidence: number;
  alternatives?: DeviceIntent[];
  error?: NLUError;
}

export interface SpeechError {
  code: 'not_supported' | 'no_permission' | 'network_error' | 'no_speech';
  message: string;
}

export interface ConversationTurn {
  input: string;
  intent: DeviceIntent | null;
  timestamp: Date;
}

export interface ConversationContext {
  sessionId: string;
  lastDeviceId?: string;
  lastAction?: string;
  lastDeviceName?: string;
  history: ConversationTurn[];
  maxHistoryLength: number;
}

// --------------- Command Router ---------------

export interface ExecutionResult {
  success: boolean;
  message: string;
  deviceId?: string;
}

export interface CommandHandler {
  canHandle(intent: DeviceIntent): boolean;
  execute(intent: DeviceIntent): Promise<ExecutionResult>;
}

// --------------- WhatsApp ---------------

export interface WhatsAppMessage {
  from: string;
  body: string;
  timestamp: Date;
  messageId: string;
}

export type WhatsAppConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'connecting'
  | 'qr_pending';

export interface WhitelistEntry {
  phoneNumber: string;
  label?: string;
  addedAt: Date;
  addedBy: string;
}

export interface WhatsAppWhitelist {
  numbers: WhitelistEntry[];
}

// --------------- Chat ---------------

export interface ChatMessage {
  id: string;
  role: 'user' | 'system';
  content: string;
  timestamp: Date;
  deviceIntent?: DeviceIntent;
  executionResult?: ExecutionResult;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: Date;
  messages: ChatMessage[];
}

// --------------- Access Log ---------------

export interface AccessLog {
  id: string;
  phoneNumber: string;
  messageBody: string;
  timestamp: Date;
  action: 'blocked' | 'allowed';
}

// --------------- DeviceNameResolver ---------------

export interface ResolveResult {
  matched: boolean;
  deviceId?: string;
  candidates?: Array<{ deviceId: string; name: string; score: number }>;
}
