import { ConversationContext, NLUResult } from '../../../types';
import { NLUProvider } from './RuleBasedNLUProvider';

// ============================================================
// LLMNLUProvider — LLM 可插拔實作（骨架 / stub）
// 預留 Ollama（本地）或 OpenAI（雲端）整合點
// ============================================================

export interface LLMNLUProviderOptions {
  /** LLM endpoint, e.g. 'http://localhost:11434' for Ollama */
  endpoint?: string;
  /** API key for cloud LLM providers (e.g. OpenAI) */
  apiKey?: string;
  /** Model name, e.g. 'llama3', 'gpt-4o' */
  model?: string;
}

export class LLMNLUProvider implements NLUProvider {
  private readonly options: LLMNLUProviderOptions;

  constructor(options: LLMNLUProviderOptions = {}) {
    this.options = options;
  }

  getName(): string {
    return 'llm';
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async parse(_input: string, _context?: ConversationContext): Promise<NLUResult> {
    // TODO: Implement LLM-based NLU
    // 1. Build a prompt with the input and conversation context
    // 2. Call the LLM endpoint (Ollama or OpenAI)
    // 3. Parse the structured JSON response into NLUResult
    return {
      intent: null,
      confidence: 0,
      error: {
        code: 'unrecognized_intent',
        message: 'LLMNLUProvider is not yet implemented',
      },
    };
  }
}
