import { ConversationContext, ConversationTurn, DeviceIntent, NLUResult } from '../../types';
import { IntentParser } from './IntentParser';
import { DeviceNameResolver } from './DeviceNameResolver';
import { ConversationContextManager } from './ConversationContextManager';
import { NLUProvider, RuleBasedNLUProvider } from './providers/RuleBasedNLUProvider';

// ============================================================
// NLUEngine — 自然語言理解引擎主模組
// ============================================================

export interface NLUEngineOptions {
  provider?: NLUProvider;
}

export class NLUEngine {
  private readonly parser: IntentParser;
  private readonly resolver: DeviceNameResolver;
  private readonly contextManager: ConversationContextManager;
  private readonly provider: NLUProvider;

  constructor(
    resolver: DeviceNameResolver,
    options: NLUEngineOptions = {},
  ) {
    this.parser = new IntentParser();
    this.resolver = resolver;
    this.contextManager = new ConversationContextManager();
    this.provider = options.provider ?? new RuleBasedNLUProvider();
  }

  getSupportedLanguages(): string[] {
    return ['zh', 'en'];
  }

  async parse(input: string, context?: ConversationContext): Promise<NLUResult> {
    // 1. Delegate to NLUProvider for initial intent extraction
    const providerResult = await this.provider.parse(input, context);

    if (providerResult.error || !providerResult.intent) {
      return providerResult;
    }

    let intent: DeviceIntent = providerResult.intent;

    // 2. Resolve pronoun references using conversation context
    if (context) {
      intent = this.contextManager.resolvePronoun(context.sessionId, intent);
    }

    // 3. Resolve device name via DeviceNameResolver
    if (intent.targetDeviceName && !intent.targetDeviceId) {
      const resolveResult = await this.resolver.resolve(intent.targetDeviceName);

      if (resolveResult.matched && resolveResult.deviceId) {
        intent = { ...intent, targetDeviceId: resolveResult.deviceId };
      } else if (!resolveResult.matched && resolveResult.candidates && resolveResult.candidates.length > 1) {
        // Ambiguous — multiple candidates
        const alternatives: DeviceIntent[] = resolveResult.candidates.map((c) => ({
          ...intent,
          targetDeviceId: c.deviceId,
          targetDeviceName: c.name,
          confidence: c.score,
        }));
        return {
          intent: null,
          confidence: 0,
          alternatives,
          error: {
            code: 'ambiguous_device',
            message: `找到多個符合「${intent.targetDeviceName}」的裝置，請確認選擇`,
            suggestions: resolveResult.candidates.map((c) => c.name),
          },
        };
      } else if (!resolveResult.matched) {
        // No match found — still return intent with empty deviceId
        // (caller can decide how to handle)
        intent = { ...intent, targetDeviceId: '' };
      }
    }

    // 4. Check for missing required parameters for certain actions
    if (intent.action === 'set' && Object.keys(intent.parameters).length === 0) {
      return {
        intent: null,
        confidence: 0,
        error: {
          code: 'missing_parameter',
          message: '請指定操作參數（例如：溫度值、亮度值）',
          suggestions: ['調到 26 度', 'set temperature to 26'],
        },
      };
    }

    // 5. Update conversation context
    const sessionId = context?.sessionId ?? 'default';
    const turn: ConversationTurn = {
      input,
      intent,
      timestamp: new Date(),
    };
    this.contextManager.updateContext(sessionId, turn);

    return {
      intent,
      confidence: intent.confidence,
    };
  }

  resetContext(sessionId: string): void {
    this.contextManager.resetContext(sessionId);
  }

  getContextManager(): ConversationContextManager {
    return this.contextManager;
  }
}
