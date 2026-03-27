import { Router } from 'express';
import type { WsServer } from '../wsServer';
import { IRController } from '../../modules/ircontroller/IRController';
import type { IRCommand } from '../../types';

export function createIrRouter(_wsServer: WsServer, sharedIrController?: IRController): Router {
  const irController = sharedIrController ?? new IRController();

  const router = Router();

  // POST /api/ir/:bridgeId/command
  // Body: { deviceId: string, command: IRCommand }
  router.post('/:bridgeId/command', async (req, res) => {
    const { bridgeId } = req.params;
    const { deviceId, command } = req.body as { deviceId: string; command: IRCommand };

    if (!deviceId || !command) {
      res.status(400).json({ success: false, error: 'deviceId and command are required' });
      return;
    }

    const result = await irController.sendCommand(bridgeId, deviceId, command);
    res.json({ success: result.success, data: result });
  });

  // GET /api/ir/:bridgeId/devices
  router.get('/:bridgeId/devices', async (req, res) => {
    const { bridgeId } = req.params;
    const devices = await irController.listIRDevices(bridgeId);
    res.json({ success: true, data: devices });
  });

  return router;
}
