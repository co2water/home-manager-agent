import { ConversationContext, ConversationTurn, DeviceIntent } from '../../types';

// ============================================================
// ConversationContextManager — 對話上下文維護
// ============================================================

const MAX_HISTORY = 10;

// Pronoun / anaphora patterns that refer to the previous device
const ZH_PRONOUN_PATTERNS = [
  /那个|那個|它|这个|這個|该|該/,
  /也把|也将|也將/,
];
const EN_PRONOUN_PATTERNS = [
  /\bit\b|\bthat\b|\bthe\s+same\b/i,
  /\balso\b.*\bit\b/i,
];

export class ConversationContextManager {
  private readonly sessions = new Map<string, ConversationContext>();

  // ---- Public API ----

  getContext(sessionId: string): ConversationContext {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, this._createEmpty(sessionId));
    }
    return this.sessions.get(sessionId)!;
  }

  updateContext(sessionId: string, turn: ConversationTurn): void {
    const ctx = this.getContext(sessionId);

    // Update last device/action from the turn's intent
    if (turn.intent) {
      if (turn.intent.targetDeviceId) ctx.lastDeviceId = turn.intent.targetDeviceId;
      if (turn.intent.targetDeviceName) ctx.lastDeviceName = turn.intent.targetDeviceName;
      if (turn.intent.action) ctx.lastAction = turn.intent.action;
    }

    // Append to history, trim to maxHistoryLength
    ctx.history.push(turn);
    if (ctx.history.length > ctx.maxHistoryLength) {
      ctx.history = ctx.history.slice(ctx.history.length - ctx.maxHistoryLength);
    }
  }

  resetContext(sessionId: string): void {
    this.sessions.set(sessionId, this._createEmpty(sessionId));
  }

  /**
   * Attempt to resolve pronoun references in a partial intent.
   * If the input contains a pronoun referring to the previous device,
   * fill in targetDeviceId / targetDeviceName from context.
   */
  resolvePronoun(sessionId: string, partialIntent: DeviceIntent): DeviceIntent {
    const ctx = this.getContext(sessionId);
    if (!ctx.lastDeviceId) return partialIntent;

    const input = partialIntent.rawInput;
    const hasPronoun =
      ZH_PRONOUN_PATTERNS.some((p) => p.test(input)) ||
      EN_PRONOUN_PATTERNS.some((p) => p.test(input));

    if (hasPronoun && !partialIntent.targetDeviceId) {
      return {
        ...partialIntent,
        targetDeviceId: ctx.lastDeviceId ?? '',
        targetDeviceName: ctx.lastDeviceName ?? partialIntent.targetDeviceName,
      };
    }

    return partialIntent;
  }

  // ---- Private helpers ----

  private _createEmpty(sessionId: string): ConversationContext {
    return {
      sessionId,
      history: [],
      maxHistoryLength: MAX_HISTORY,
    };
  }
}
