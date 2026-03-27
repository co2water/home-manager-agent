import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'http';
import type { WSEventName, WSEventMap, WSMessage } from '../types/api';

export class WsServer {
  private wss: WebSocketServer;

  constructor(wss: WebSocketServer) {
    this.wss = wss;
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      console.log(`[WS] Client connected from ${req.socket.remoteAddress}`);
      ws.on('close', () => console.log('[WS] Client disconnected'));
      ws.on('error', (err) => console.error('[WS] Error:', err));
    });
  }

  broadcast<T extends WSEventName>(event: T, data: WSEventMap[T]): void {
    const message: WSMessage<T> = { event, data };
    const payload = JSON.stringify(message);
    this.wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    });
  }
}
