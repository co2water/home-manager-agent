import { Router } from 'express';
import type { WsServer } from '../wsServer';
import type { CommandRouter } from '../../modules/commandrouter/CommandRouter';
import type { DeviceIntent } from '../../types';

export function createCommandRouter(_wsServer: WsServer, commandRouter?: CommandRouter): Router {
  const router = Router();

  // POST /api/command/execute
  router.post('/execute', async (req, res) => {
    if (!commandRouter) {
      res.status(503).json({ success: false, message: 'CommandRouter 尚未初始化' });
      return;
    }

    const intent = req.body as DeviceIntent;

    if (!intent || typeof intent !== 'object') {
      res.status(400).json({ success: false, message: '請求格式錯誤：缺少 DeviceIntent' });
      return;
    }

    try {
      const result = await commandRouter.execute(intent);
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, message: `伺服器錯誤：${message}` });
    }
  });

  return router;
}
