// ============================================================
// API Types — REST request/response & WebSocket events
// ============================================================

import type {
  DiscoveredDevice,
  ConnectionProfile,
  ConnectionResult,
  Credentials,
  DeviceConfig,
  WriteResult,
  IRCommand,
  IRCommandResult,
  IRDevice,
  WhatsAppConnectionStatus,
  NLUResult,
  DeviceIntent,
  ExecutionResult,
  AccessLog,
  DeviceStatus,
} from './index';

// --------------- Scanner ---------------

export interface ScanStartResponse {
  started: boolean;
}

export interface ScanStopResponse {
  stopped: boolean;
}

export type ScanDevicesResponse = DiscoveredDevice[];

// --------------- Connector ---------------

export interface ConnectRequest {
  credentials?: Credentials;
}

export type ConnectResponse = ConnectionResult;

export interface DisconnectResponse {
  success: boolean;
}

// --------------- Configurator ---------------

export type GetConfigResponse = DeviceConfig;

export interface PutConfigRequest {
  config: DeviceConfig;
}

export type PutConfigResponse = WriteResult;

export interface ImportConfigRequest {
  json: string;
}

export type ImportConfigResponse = WriteResult;

export type ExportConfigResponse = string;

// --------------- DeviceRegistry ---------------

export type GetDevicesResponse = ConnectionProfile[];

export interface DeleteDeviceResponse {
  success: boolean;
}

// --------------- IRController ---------------

export interface SendIRCommandRequest {
  command: IRCommand;
}

export type SendIRCommandResponse = IRCommandResult;

export type ListIRDevicesResponse = IRDevice[];

// --------------- WhatsApp ---------------

export type GetWhatsAppStatusResponse = WhatsAppConnectionStatus;

export type GetWhatsAppQRResponse = string;

export interface AddWhitelistRequest {
  phoneNumber: string;
  label?: string;
}

export interface AddWhitelistResponse {
  success: boolean;
}

export interface RemoveWhitelistResponse {
  success: boolean;
}

export type GetWhitelistResponse = string[];

// --------------- NLU ---------------

export interface ParseNLURequest {
  input: string;
  sessionId: string;
}

export type ParseNLUResponse = NLUResult;

// --------------- CommandRouter ---------------

export interface ExecuteCommandRequest {
  intent: DeviceIntent;
}

export type ExecuteCommandResponse = ExecutionResult;

// --------------- AccessLog ---------------

export interface GetAccessLogsQuery {
  from?: string; // ISO 8601
  to?: string;   // ISO 8601
  phoneNumber?: string;
}

export type GetAccessLogsResponse = AccessLog[];

// --------------- WebSocket Events ---------------

export interface WSEventMap {
  'device:discovered': DiscoveredDevice;
  'device:status_changed': { deviceId: string; status: DeviceStatus };
  'device:offline': string; // deviceId
  'scan:timeout': null;
  'whatsapp:qr_ready': string; // QR data
  'whatsapp:connected': null;
  'whatsapp:disconnected': string; // reason
  'chat:stream_chunk': { sessionId: string; chunk: string };
}

export type WSEventName = keyof WSEventMap;

export interface WSMessage<T extends WSEventName = WSEventName> {
  event: T;
  data: WSEventMap[T];
}

// --------------- Generic API Response Wrapper ---------------

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;
