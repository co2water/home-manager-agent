import { Router } from 'express';
import type { WsServer } from '../wsServer';
import type { AccessLogStore } from '../../modules/whatsapp/AccessLogStore';
import type { GetAccessLogsQuery } from '../../types/api';

export function createAccessLogsRouter(_wsServer: WsServer, accessLogStore?: AccessLogStore): Router {
  const router = Router();

  // GET /api/access-logs
  router.get('/', (req, res) => {
    if (!accessLogStore) {
      res.json({ success: true, data: [] });
      return;
    }

    const query = req.query as GetAccessLogsQuery;
    const filter: { from?: Date; to?: Date; phoneNumber?: string } = {};

    if (query.from) {
      filter.from = new Date(query.from);
    }
    if (query.to) {
      filter.to = new Date(query.to);
    }
    if (query.phoneNumber) {
      filter.phoneNumber = query.phoneNumber;
    }

    accessLogStore
      .query(Object.keys(filter).length > 0 ? filter : undefined)
      .then((logs) => res.json({ success: true, data: logs }))
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ success: false, error: { code: 'ACCESS_LOG_ERROR', message } });
      });
  });

  return router;
}
