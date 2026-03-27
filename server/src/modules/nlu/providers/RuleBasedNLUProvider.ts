import { ConversationContext, DeviceIntent, NLUResult } from '../../../types';
import { IntentParser } from '../IntentParser';

// ============================================================
// RuleBasedNLUProvider — 規則引擎 + 關鍵詞匹配
// ============================================================

export interface NLUProvider {
  parse(input: string, context?: ConversationContext): Promise<NLUResult>;
  getName(): string;
}

function detectLanguage(text: string): 'zh' | 'en' {
  // Simple heuristic: if more than 20% of chars are CJK, treat as Chinese
  const cjkCount = (text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length;
  return cjkCount / Math.max(text.length, 1) > 0.2 ? 'zh' : 'en';
}

export class RuleBasedNLUProvider implements NLUProvider {
  private readonly parser = new IntentParser();

  getName(): string {
    return 'rule-based';
  }

  async parse(input: string, _context?: ConversationContext): Promise<NLUResult> {
    if (!input || !input.trim()) {
      return {
        intent: null,
        confidence: 0,
        error: {
          code: 'unrecognized_intent',
          message: '無法理解指令，請重新描述',
          suggestions: ['打開客廳冷氣', '關燈', 'turn on living room AC', 'turn off the light'],
        },
      };
    }

    const language = detectLanguage(input);
    const intent: DeviceIntent | null = this.parser.extractIntent(input, language);

    if (!intent || !intent.action) {
      return {
        intent: null,
        confidence: 0,
        error: {
          code: 'unrecognized_intent',
          message: '無法理解指令，請重新描述',
          suggestions: ['打開客廳冷氣', '關燈', 'turn on living room AC', 'turn off the light'],
        },
      };
    }

    return {
      intent,
      confidence: intent.confidence,
    };
  }
}
