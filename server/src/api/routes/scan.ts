import { Router } from 'express';
import type { WsServer } from '../wsServer';
import { Scanner } from '../../modules/scanner/Scanner';

export function createScanRouter(wsServer: WsServer, sharedScanner?: Scanner): Router {
  // Use the shared scanner if provided, otherwise create a local one
  const scanner = sharedScanner ?? new Scanner();

  // Wire up WebSocket push events only when using a local (non-shared) scanner
  // (shared scanner events are wired in index.ts)
  if (!sharedScanner) {
    scanner.onDeviceDiscovered((device) => {
      wsServer.broadcast('device:discovered', device);
    });

    scanner.onScanTimeout(() => {
      wsServer.broadcast('scan:timeout', null);
    });
  }

  const router = Router();

  // POST /api/scan/start
  router.post('/start', (_req, res) => {
    scanner.startScan();
    res.json({ success: true, data: { started: true } });
  });

  // POST /api/scan/stop
  router.post('/stop', (_req, res) => {
    scanner.stopScan();
    res.json({ success: true, data: { stopped: true } });
  });

  // GET /api/scan/devices
  router.get('/devices', (_req, res) => {
    res.json({ success: true, data: scanner.getDiscoveredDevices() });
  });

  return router;
}
