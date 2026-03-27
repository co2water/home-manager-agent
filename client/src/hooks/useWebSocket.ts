// ============================================================
// useWebSocket — shared WebSocket hook
// ============================================================

import { useEffect, useRef, useCallback } from 'react';
import type { WSEventName, WSEventMap } from '../types';

const WS_URL =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? 'wss://localhost:3001'
    : 'ws://localhost:3001';

type Handler<K extends WSEventName> = (data: WSEventMap[K]) => void;

export function useWebSocket<K extends WSEventName>(
  event: K,
  handler: Handler<K>,
  enabled = true,
) {
  const wsRef = useRef<WebSocket | null>(null);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (!enabled) return;
    try {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onmessage = (e: MessageEvent) => {
        try {
          const msg = JSON.parse(e.data as string) as { type: string; data: unknown };
          if (msg.type === event) {
            handlerRef.current(msg.data as WSEventMap[K]);
          }
        } catch {
          // ignore parse errors
        }
      };

      ws.onclose = () => {
        if (enabled) {
          reconnectTimer.current = setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      if (enabled) {
        reconnectTimer.current = setTimeout(connect, 3000);
      }
    }
  }, [event, enabled]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);
}

/** Subscribe to multiple WS events with a single connection */
export function useWebSocketMulti(
  handlers: Partial<{ [K in WSEventName]: (data: WSEventMap[K]) => void }>,
  enabled = true,
) {
  const wsRef = useRef<WebSocket | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (!enabled) return;
    try {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onmessage = (e: MessageEvent) => {
        try {
          const msg = JSON.parse(e.data as string) as { type: string; data: unknown };
          const h = handlersRef.current[msg.type as WSEventName];
          if (h) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (h as (d: any) => void)(msg.data);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (enabled) {
          reconnectTimer.current = setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => ws.close();
    } catch {
      if (enabled) {
        reconnectTimer.current = setTimeout(connect, 3000);
      }
    }
  }, [enabled]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);
}
