import { Router } from 'express';
import type { WsServer } from '../wsServer';
import { Connector } from '../../modules/connector/Connector';
import { Configurator } from '../../modules/configurator/Configurator';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { HealthMonitor } from '../../modules/healthmonitor/HealthMonitor';
import type { SharedInstances } from '../router';
import type { Credentials, DeviceConfig } from '../../types';

export function createDevicesRouter(_wsServer: WsServer, instances?: SharedInstances): Router {
  // Use shared instances if provided, otherwise create local ones
  const registry = instances?.registry ?? new DeviceRegistry();
  const connector = instances?.connector ?? new Connector({ registry });
  const configurator = instances?.configurator ?? new Configurator();
  const healthMonitor = instances?.healthMonitor ?? new HealthMonitor();

  const router = Router();

  // GET /api/devices — list all known devices from registry
  router.get('/', async (_req, res) => {
    try {
      const profiles = await registry.loadAll();
      res.json({ success: true, data: profiles });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // DELETE /api/devices/:id — remove a device, disconnect, and stop monitoring (10.5)
  router.delete('/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const removed = await registry.delete(id);
      if (!removed) {
        res.status(404).json({ success: false, error: 'Device not found' });
        return;
      }
      // Disconnect if currently connected
      await connector.disconnect(id);
      // Stop health monitoring
      healthMonitor.stopMonitoring(id);
      res.json({ success: true, data: removed });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // POST /api/devices/:id/connect — connect to a discovered device
  router.post('/:id/connect', async (req, res) => {
    try {
      const { id } = req.params;
      const credentials = req.body as Credentials | undefined;

      const deviceInfo = req.body?.device;
      if (!deviceInfo) {
        res.status(400).json({
          success: false,
          error: 'Request body must include a "device" field with DiscoveredDevice info',
        });
        return;
      }

      const device = { ...deviceInfo, id };
      const result = await connector.connect(device, credentials?.password !== undefined ? credentials : undefined);

      if (result.success) {
        res.json({ success: true, data: result.profile });
      } else {
        res.status(422).json({ success: false, error: result.error });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // POST /api/devices/:id/disconnect — disconnect from a device
  router.post('/:id/disconnect', async (req, res) => {
    try {
      const { id } = req.params;
      await connector.disconnect(id);
      res.json({ success: true, data: null });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // GET /api/devices/:id/config
  router.get('/:id/config', async (req, res) => {
    try {
      const { id } = req.params;
      const config = await configurator.readConfig(id);
      res.json({ success: true, data: config });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // PUT /api/devices/:id/config
  router.put('/:id/config', async (req, res) => {
    try {
      const { id } = req.params;
      const config = req.body as DeviceConfig;
      if (!config || typeof config !== 'object') {
        res.status(400).json({ success: false, error: 'Request body must be a DeviceConfig object' });
        return;
      }
      const result = await configurator.writeConfig(id, config);
      if (result.success) {
        res.json({ success: true, data: result });
      } else {
        res.status(422).json({ success: false, error: result.error });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // GET /api/devices/:id/config/export
  router.get('/:id/config/export', async (req, res) => {
    try {
      const { id } = req.params;
      const json = await configurator.exportConfig(id);
      res.json({ success: true, data: json });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // POST /api/devices/:id/config/import
  router.post('/:id/config/import', async (req, res) => {
    try {
      const { id } = req.params;
      const { json } = req.body as { json?: string };
      if (typeof json !== 'string') {
        res.status(400).json({ success: false, error: 'Request body must include a "json" string field' });
        return;
      }
      const result = await configurator.importConfig(id, json);
      if (result.success) {
        res.json({ success: true, data: result });
      } else {
        res.status(422).json({ success: false, error: result.error });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  return router;
}
