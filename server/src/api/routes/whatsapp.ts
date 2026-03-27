import { Router } from 'express';
import type { WsServer } from '../wsServer';
import type { WhatsAppChannel } from '../../modules/whatsapp/WhatsAppChannel';
import type { WhatsAppWhitelistManager } from '../../modules/whatsapp/WhatsAppWhitelistManager';

export function createWhatsappRouter(
  wsServer: WsServer,
  channel?: WhatsAppChannel,
  whitelist?: WhatsAppWhitelistManager,
): Router {
  const router = Router();

  // GET /api/whatsapp/status
  router.get('/status', (_req, res) => {
    const status = channel ? channel.getConnectionStatus() : 'disconnected';
    res.json({ success: true, data: status });
  });

  // GET /api/whatsapp/qr
  router.get('/qr', (_req, res) => {
    if (!channel) {
      res.json({ success: true, data: null });
      return;
    }
    channel
      .getQRCode()
      .then((qr) => {
        // Push QR code via WebSocket
        wsServer.broadcast('whatsapp:qr_ready', qr);
        res.json({ success: true, data: qr });
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ success: false, error: { code: 'QR_ERROR', message } });
      });
  });

  // POST /api/whatsapp/whitelist
  router.post('/whitelist', (req, res) => {
    if (!whitelist) {
      res.json({ success: true, data: null });
      return;
    }
    const { phoneNumber, label } = req.body as { phoneNumber?: string; label?: string };
    if (!phoneNumber) {
      res.status(400).json({ success: false, error: { code: 'MISSING_PHONE', message: '缺少 phoneNumber 欄位' } });
      return;
    }
    whitelist
      .addNumber(phoneNumber, label)
      .then(() => res.json({ success: true, data: { phoneNumber } }))
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ success: false, error: { code: 'WHITELIST_ERROR', message } });
      });
  });

  // DELETE /api/whatsapp/whitelist/:phoneNumber
  router.delete('/whitelist/:phoneNumber', (req, res) => {
    if (!whitelist) {
      res.json({ success: true, data: null });
      return;
    }
    const { phoneNumber } = req.params;
    whitelist
      .removeNumber(decodeURIComponent(phoneNumber))
      .then(() => res.json({ success: true, data: { phoneNumber } }))
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ success: false, error: { code: 'WHITELIST_ERROR', message } });
      });
  });

  // GET /api/whatsapp/whitelist
  router.get('/whitelist', (_req, res) => {
    if (!whitelist) {
      res.json({ success: true, data: [] });
      return;
    }
    whitelist
      .listNumbers()
      .then((numbers) => res.json({ success: true, data: numbers }))
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ success: false, error: { code: 'WHITELIST_ERROR', message } });
      });
  });

  return router;
}
