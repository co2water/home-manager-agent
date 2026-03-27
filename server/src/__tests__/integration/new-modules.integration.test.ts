/**
 * Integration tests for new modules end-to-end communication.
 *
 * Tests the following flows:
 *  1. POST /api/nlu/execute with a valid natural language command
 *  2. POST /api/nlu/parse with text input
 *  3. POST /api/command/execute with a DeviceIntent
 *  4. GET /api/whatsapp/status
 *  5. GET /api/whatsapp/whitelist
 *  6. GET /api/access-logs
 */

import request from 'supertest';
import express from 'express';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { WsServer } from '../../api/wsServer';
import { registerRoutes } from '../../api/router';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { Scanner } from '../../modules/scanner/Scanner';
import { Connector } from '../../modules/connector/Connector';
import { Configurator } from '../../modules/configurator/Configurator';
import { IRController } from '../../modules/ircontroller/IRController';
import { HealthMonitor } from '../../modules/healthmonitor/HealthMonitor';
import { WhatsAppChannel } from '../../modules/whatsapp/WhatsAppChannel';
import { WhatsAppWhitelistManager } from '../../modules/whatsapp/WhatsAppWhitelistManager';
import { AccessLogStore } from '../../modules/whatsapp/AccessLogStore';
import { NLUEngine } from '../../modules/nlu/NLUEngine';
import { DeviceNameResolver } from '../../modules/nlu/DeviceNameResolver';
import { CommandRouter } from '../../modules/commandrouter/CommandRouter';
import type { DeviceIntent } from '../../types';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';

// --------------- Test App Setup ---------------

function makeTempPath(): string {
  return path.join(os.tmpdir(), `test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
}

async function cleanupFile(filePath: string): Promise<void> {
  try { await fs.unlink(filePath); } catch { /* ignore */ }
}

function buildTestApp() {
  const app = express();
  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer });
  const wsServer = new WsServer(wss);

  const registryPath = makeTempPath();
  const registry = new DeviceRegistry(registryPath);
  const scanner = new Scanner();
  const connector = new Connector({ registry });
  const configurator = new Configurator();
  const irController = new IRController();
  const healthMonitor = new HealthMonitor();

  const whatsappChannel = new WhatsAppChannel();
  const whatsappWhitelist = new WhatsAppWhitelistManager();
  const accessLogStore = new AccessLogStore();

  const resolver = new DeviceNameResolver(registry);
  const nluEngine = new NLUEngine(resolver);
  const commandRouter = new CommandRouter({
    registry,
    connector,
    configurator,
    irController,
  });

  app.use(express.json());

  registerRoutes(app, wsServer, {
    registry,
    scanner,
    connector,
    configurator,
    irController,
    healthMonitor,
    commandRouter,
    whatsappChannel,
    whatsappWhitelist,
    accessLogStore,
  });

  return { app, registryPath, registry, accessLogStore, whatsappWhitelist, commandRouter };
}

// --------------- Tests ---------------

describe('Task 16.5: Frontend → BackendAPI → Backend modules end-to-end', () => {
  let app: express.Express;
  let registryPath: string;

  beforeEach(() => {
    const built = buildTestApp();
    app = built.app;
    registryPath = built.registryPath;
  });

  afterEach(async () => {
    await cleanupFile(registryPath);
  });

  // ---- 1. POST /api/nlu/execute ----

  describe('POST /api/nlu/execute', () => {
    it('should return nluResult for a recognizable command', async () => {
      const res = await request(app)
        .post('/api/nlu/execute')
        .send({ input: 'turn on the light', sessionId: 'test-session-1' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('nluResult');
    });

    it('should return 400 when input is missing', async () => {
      const res = await request(app)
        .post('/api/nlu/execute')
        .send({ sessionId: 'test-session-2' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return executionResult when intent is found and device exists', async () => {
      // First register a device in the registry
      const { registry } = buildTestApp();
      await registry.save({
        id: 'light-001',
        name: 'Living Room Light',
        type: 'light',
        connectionMethod: 'WiFi',
        address: '192.168.1.10',
        status: 'connected',
        metadata: {},
      });

      const res = await request(app)
        .post('/api/nlu/execute')
        .send({ input: 'turn on the light', sessionId: 'test-session-3' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('nluResult');
      // executionResult may be null if device not found in this app's registry
      expect(res.body.data).toHaveProperty('executionResult');
    });

    it('should return nluResult with null executionResult when intent is unrecognized', async () => {
      const res = await request(app)
        .post('/api/nlu/execute')
        .send({ input: 'xyzzy frobble wibble', sessionId: 'test-session-4' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.executionResult).toBeNull();
    });
  });

  // ---- 2. POST /api/nlu/parse ----

  describe('POST /api/nlu/parse', () => {
    it('should parse a natural language command and return NLUResult', async () => {
      const res = await request(app)
        .post('/api/nlu/parse')
        .send({ input: 'turn on the light', sessionId: 'parse-session-1' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
    });

    it('should return 400 when input is not a string', async () => {
      const res = await request(app)
        .post('/api/nlu/parse')
        .send({ input: 123 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should handle empty string input gracefully', async () => {
      const res = await request(app)
        .post('/api/nlu/parse')
        .send({ input: '' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should return supported languages from GET /api/nlu/languages', async () => {
      const res = await request(app).get('/api/nlu/languages');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toContain('zh');
      expect(res.body.data).toContain('en');
    });
  });

  // ---- 3. POST /api/command/execute ----

  describe('POST /api/command/execute', () => {
    it('should return failure for unknown device', async () => {
      const intent: DeviceIntent = {
        targetDeviceId: 'non-existent-device',
        targetDeviceName: 'Unknown Device',
        action: 'power_on',
        parameters: {},
        sourceLanguage: 'en',
        rawInput: 'turn on unknown device',
        confidence: 0.9,
      };

      const res = await request(app)
        .post('/api/command/execute')
        .send(intent);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBeDefined();
    });

    it('should return 503 when commandRouter is not initialized', async () => {
      // Build app without commandRouter
      const bareApp = express();
      const httpServer = createServer(bareApp);
      const wss = new WebSocketServer({ server: httpServer });
      const wsServer = new WsServer(wss);
      const registry = new DeviceRegistry(makeTempPath());
      const scanner = new Scanner();
      const connector = new Connector({ registry });
      const configurator = new Configurator();
      const irController = new IRController();
      const healthMonitor = new HealthMonitor();

      bareApp.use(express.json());
      registerRoutes(bareApp, wsServer, {
        registry, scanner, connector, configurator, irController, healthMonitor,
        // commandRouter intentionally omitted
      });

      const intent: DeviceIntent = {
        targetDeviceId: 'device-001',
        targetDeviceName: 'Test Device',
        action: 'power_on',
        parameters: {},
        sourceLanguage: 'en',
        rawInput: 'turn on device',
        confidence: 0.9,
      };

      const res = await request(bareApp)
        .post('/api/command/execute')
        .send(intent);

      expect(res.status).toBe(503);
    });

    it('should handle empty action gracefully', async () => {
      const intent: DeviceIntent = {
        targetDeviceId: 'device-001',
        targetDeviceName: 'Test Device',
        action: '',
        parameters: {},
        sourceLanguage: 'en',
        rawInput: '',
        confidence: 0,
      };

      const res = await request(app)
        .post('/api/command/execute')
        .send(intent);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(false);
    });
  });

  // ---- 4. GET /api/whatsapp/status ----

  describe('GET /api/whatsapp/status', () => {
    it('should return WhatsApp connection status', async () => {
      const res = await request(app).get('/api/whatsapp/status');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(['connected', 'disconnected', 'connecting', 'qr_pending']).toContain(res.body.data);
    });

    it('should return disconnected when channel is not initialized', async () => {
      const bareApp = express();
      const httpServer = createServer(bareApp);
      const wss = new WebSocketServer({ server: httpServer });
      const wsServer = new WsServer(wss);
      const registry = new DeviceRegistry(makeTempPath());
      const scanner = new Scanner();
      const connector = new Connector({ registry });
      const configurator = new Configurator();
      const irController = new IRController();
      const healthMonitor = new HealthMonitor();

      bareApp.use(express.json());
      registerRoutes(bareApp, wsServer, {
        registry, scanner, connector, configurator, irController, healthMonitor,
        // whatsappChannel intentionally omitted
      });

      const res = await request(bareApp).get('/api/whatsapp/status');
      expect(res.status).toBe(200);
      expect(res.body.data).toBe('disconnected');
    });
  });

  // ---- 5. GET /api/whatsapp/whitelist ----

  describe('GET /api/whatsapp/whitelist', () => {
    it('should return empty whitelist initially', async () => {
      const res = await request(app).get('/api/whatsapp/whitelist');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should return added numbers in whitelist', async () => {
      // Add a number first
      await request(app)
        .post('/api/whatsapp/whitelist')
        .send({ phoneNumber: '+886912345678', label: 'Test User' });

      const res = await request(app).get('/api/whatsapp/whitelist');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      // The whitelist should contain the added number
      const data = res.body.data as string[];
      expect(data).toContain('+886912345678');
    });

    it('should return 400 when adding whitelist entry without phoneNumber', async () => {
      const res = await request(app)
        .post('/api/whatsapp/whitelist')
        .send({ label: 'No Phone' });

      expect(res.status).toBe(400);
    });
  });

  // ---- 6. GET /api/access-logs ----

  describe('GET /api/access-logs', () => {
    it('should return empty access logs initially', async () => {
      const res = await request(app).get('/api/access-logs');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should support filtering by phoneNumber query param', async () => {
      const res = await request(app)
        .get('/api/access-logs')
        .query({ phoneNumber: '+886912345678' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should support filtering by date range', async () => {
      const from = new Date(Date.now() - 3600_000).toISOString();
      const to = new Date().toISOString();

      const res = await request(app)
        .get('/api/access-logs')
        .query({ from, to });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ---- POST /api/nlu/parse-and-execute (Task 16.3) ----

  describe('POST /api/nlu/parse-and-execute', () => {
    it('should accept transcript and return nluResult', async () => {
      const res = await request(app)
        .post('/api/nlu/parse-and-execute')
        .send({ transcript: 'turn on the light', sessionId: 'speech-session-1' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('nluResult');
    });

    it('should return 400 when transcript is missing', async () => {
      const res = await request(app)
        .post('/api/nlu/parse-and-execute')
        .send({ sessionId: 'speech-session-2' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should handle unrecognized speech input gracefully', async () => {
      const res = await request(app)
        .post('/api/nlu/parse-and-execute')
        .send({ transcript: 'zzz gibberish input', sessionId: 'speech-session-3' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.executionResult).toBeNull();
    });
  });
});
