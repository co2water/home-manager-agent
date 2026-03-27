import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { WsServer } from './api/wsServer';
import { registerRoutes } from './api/router';
import { DeviceRegistry } from './registry/DeviceRegistry';
import { Scanner } from './modules/scanner/Scanner';
import { Connector } from './modules/connector/Connector';
import { Configurator } from './modules/configurator/Configurator';
import { IRController } from './modules/ircontroller/IRController';
import { HealthMonitor } from './modules/healthmonitor/HealthMonitor';
import { WhatsAppChannel } from './modules/whatsapp/WhatsAppChannel';
import { WhatsAppWhitelistManager } from './modules/whatsapp/WhatsAppWhitelistManager';
import { AccessLogStore } from './modules/whatsapp/AccessLogStore';
import { NLUEngine } from './modules/nlu/NLUEngine';
import { DeviceNameResolver } from './modules/nlu/DeviceNameResolver';
import { CommandRouter } from './modules/commandrouter/CommandRouter';
import { WhatsAppMessageHandler } from './modules/whatsapp/WhatsAppMessageHandler';

const app = express();
const httpServer = createServer(app);
const wss = new WebSocketServer({ server: httpServer });
const wsServer = new WsServer(wss);

// --------------- Shared Module Instances ---------------

const registry = new DeviceRegistry();
const scanner = new Scanner();
const connector = new Connector({ registry });
const configurator = new Configurator();
const irController = new IRController();
const healthMonitor = new HealthMonitor();

// WhatsApp modules
const whatsappChannel = new WhatsAppChannel();
const whatsappWhitelist = new WhatsAppWhitelistManager();
const accessLogStore = new AccessLogStore();

// NLU + CommandRouter modules
const deviceNameResolver = new DeviceNameResolver(registry);
const nluEngine = new NLUEngine(deviceNameResolver);
const commandRouter = new CommandRouter({
  registry,
  connector,
  configurator,
  irController,
});

// Wire WhatsApp → NLU → CommandRouter (Task 16.1)
new WhatsAppMessageHandler({
  channel: whatsappChannel,
  whitelist: whatsappWhitelist,
  accessLogStore,
  nluEngine,
  commandRouter,
});

// --------------- HealthMonitor → DeviceRegistry integration (10.4) ---------------

healthMonitor.onDeviceOffline((deviceId) => {
  // Update registry status to offline
  registry.updateStatus(deviceId, 'offline').catch((err: unknown) => {
    console.error(`[HealthMonitor] Failed to update status for device "${deviceId}":`, err);
  });

  // Push WebSocket events
  wsServer.broadcast('device:offline', deviceId);
  wsServer.broadcast('device:status_changed', { deviceId, status: 'offline' });
});

// --------------- Scanner → WsServer integration ---------------

scanner.onDeviceDiscovered((device) => {
  wsServer.broadcast('device:discovered', device);
});

scanner.onScanTimeout(() => {
  wsServer.broadcast('scan:timeout', null);
});

// --------------- WhatsApp → WsServer integration ---------------

whatsappChannel.onQRCodeReady((qrData) => {
  wsServer.broadcast('whatsapp:qr_ready', qrData);
});

whatsappChannel.onConnected(() => {
  wsServer.broadcast('whatsapp:connected', null);
});

whatsappChannel.onDisconnected((reason) => {
  wsServer.broadcast('whatsapp:disconnected', reason);
});

// Middleware
app.use(cors());
app.use(express.json());

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Register all API routes with shared instances
registerRoutes(app, wsServer, {
  registry,
  scanner,
  connector,
  configurator,
  irController,
  healthMonitor,
  commandRouter,
  nluEngine,
  whatsappChannel,
  whatsappWhitelist,
  accessLogStore,
});

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Error]', err);
  res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: err.message } });
});

const PORT = process.env.PORT ?? 3001;
httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

export {
  app,
  httpServer,
  wss,
  wsServer,
  registry,
  scanner,
  connector,
  configurator,
  irController,
  healthMonitor,
  commandRouter,
  nluEngine,
  whatsappChannel,
  whatsappWhitelist,
  accessLogStore,
};
