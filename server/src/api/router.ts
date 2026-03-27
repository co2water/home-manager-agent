import type { Express } from 'express';
import type { WsServer } from './wsServer';
import type { DeviceRegistry } from '../registry/DeviceRegistry';
import type { Scanner } from '../modules/scanner/Scanner';
import type { Connector } from '../modules/connector/Connector';
import type { Configurator } from '../modules/configurator/Configurator';
import type { IRController } from '../modules/ircontroller/IRController';
import type { HealthMonitor } from '../modules/healthmonitor/HealthMonitor';
import type { CommandRouter } from '../modules/commandrouter/CommandRouter';
import type { WhatsAppChannel } from '../modules/whatsapp/WhatsAppChannel';
import type { WhatsAppWhitelistManager } from '../modules/whatsapp/WhatsAppWhitelistManager';
import type { AccessLogStore } from '../modules/whatsapp/AccessLogStore';
import type { NLUEngine } from '../modules/nlu/NLUEngine';
import { createScanRouter } from './routes/scan';
import { createDevicesRouter } from './routes/devices';
import { createIrRouter } from './routes/ir';
import { createWhatsappRouter } from './routes/whatsapp';
import { createNluRouter } from './routes/nlu';
import { createCommandRouter } from './routes/command';
import { createAccessLogsRouter } from './routes/accessLogs';

export interface SharedInstances {
  registry: DeviceRegistry;
  scanner: Scanner;
  connector: Connector;
  configurator: Configurator;
  irController: IRController;
  healthMonitor: HealthMonitor;
  commandRouter?: CommandRouter;
  nluEngine?: NLUEngine;
  whatsappChannel?: WhatsAppChannel;
  whatsappWhitelist?: WhatsAppWhitelistManager;
  accessLogStore?: AccessLogStore;
}

export function registerRoutes(app: Express, wsServer: WsServer, instances?: SharedInstances): void {
  app.use('/api/scan', createScanRouter(wsServer, instances?.scanner));
  app.use('/api/devices', createDevicesRouter(wsServer, instances));
  app.use('/api/ir', createIrRouter(wsServer, instances?.irController));
  app.use(
    '/api/whatsapp',
    createWhatsappRouter(wsServer, instances?.whatsappChannel, instances?.whatsappWhitelist),
  );
  app.use('/api/nlu', createNluRouter(wsServer, instances?.commandRouter, instances?.nluEngine));
  app.use('/api/command', createCommandRouter(wsServer, instances?.commandRouter));
  app.use('/api/access-logs', createAccessLogsRouter(wsServer, instances?.accessLogStore));
}
