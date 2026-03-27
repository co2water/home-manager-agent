import { Router, Request, Response } from 'express';
import type { WsServer } from '../wsServer';
import type { CommandRouter } from '../../modules/commandrouter/CommandRouter';
import type { NLUEngine as NLUEngineType } from '../../modules/nlu/NLUEngine';
import { NLUEngine } from '../../modules/nlu/NLUEngine';
import { DeviceNameResolver } from '../../modules/nlu/DeviceNameResolver';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { ConversationContext } from '../../types';

// Fallback singleton (used only when no engine is injected — e.g. in tests)
let _fallbackEngine: NLUEngine | null = null;

function getFallbackEngine(): NLUEngine {
  if (!_fallbackEngine) {
    const registry = new DeviceRegistry();
    const resolver = new DeviceNameResolver(registry);
    _fallbackEngine = new NLUEngine(resolver);
  }
  return _fallbackEngine;
}

export function createNluRouter(
  _wsServer: WsServer,
  commandRouter?: CommandRouter,
  injectedEngine?: NLUEngineType,
): Router {
  const router = Router();

  function getEngine(): NLUEngineType {
    return injectedEngine ?? getFallbackEngine();
  }

  // POST /api/nlu/parse
  // Body: { input: string, sessionId?: string, context?: ConversationContext }
  router.post('/parse', async (req: Request, res: Response) => {
    const { input, sessionId, context } = req.body as {
      input?: string;
      sessionId?: string;
      context?: ConversationContext;
    };

    if (typeof input !== 'string') {
      res.status(400).json({ success: false, error: 'input must be a string' });
      return;
    }

    try {
      const engine = getEngine();

      const ctx: ConversationContext | undefined = context
        ? context
        : sessionId
        ? engine.getContextManager().getContext(sessionId)
        : undefined;

      const result = await engine.parse(input, ctx);
      res.json({ success: true, data: result });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // POST /api/nlu/execute
  // Body: { input: string, sessionId: string }
  // Calls NLUEngine.parse() then CommandRouter.execute() if intent found
  // Returns { nluResult, executionResult }
  router.post('/execute', async (req: Request, res: Response) => {
    const { input, sessionId } = req.body as {
      input?: string;
      sessionId?: string;
    };

    if (typeof input !== 'string') {
      res.status(400).json({ success: false, error: 'input must be a string' });
      return;
    }

    try {
      const engine = getEngine();
      const sid = sessionId ?? 'default';
      const ctx = engine.getContextManager().getContext(sid);

      const nluResult = await engine.parse(input, ctx);

      if (!nluResult.intent || nluResult.error) {
        res.json({ success: true, data: { nluResult, executionResult: null } });
        return;
      }

      if (!commandRouter) {
        res.json({ success: true, data: { nluResult, executionResult: null } });
        return;
      }

      const executionResult = await commandRouter.execute(nluResult.intent);

      // Optionally stream result via WebSocket
      _wsServer.broadcast('chat:stream_chunk', {
        sessionId: sid,
        chunk: executionResult.message,
      });

      res.json({ success: true, data: { nluResult, executionResult } });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // POST /api/nlu/parse-and-execute
  // Body: { transcript: string, sessionId: string }
  // Used by SpeechRecognizer frontend module
  router.post('/parse-and-execute', async (req: Request, res: Response) => {
    const { transcript, sessionId } = req.body as {
      transcript?: string;
      sessionId?: string;
    };

    if (typeof transcript !== 'string') {
      res.status(400).json({ success: false, error: 'transcript must be a string' });
      return;
    }

    try {
      const engine = getEngine();
      const sid = sessionId ?? 'default';
      const ctx = engine.getContextManager().getContext(sid);

      const nluResult = await engine.parse(transcript, ctx);

      if (!nluResult.intent || nluResult.error) {
        res.json({ success: true, data: { nluResult, executionResult: null } });
        return;
      }

      if (!commandRouter) {
        res.json({ success: true, data: { nluResult, executionResult: null } });
        return;
      }

      const executionResult = await commandRouter.execute(nluResult.intent);

      res.json({ success: true, data: { nluResult, executionResult } });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ success: false, error: message });
    }
  });

  // GET /api/nlu/languages
  router.get('/languages', (_req, res) => {
    const engine = getEngine();
    res.json({ success: true, data: engine.getSupportedLanguages() });
  });

  return router;
}
