// ============================================================
// SpeechRecognizer — Web Speech API 語音識別（前端模組）
// ============================================================

export interface SpeechError {
  code: 'not_supported' | 'no_permission' | 'network_error' | 'no_speech';
  message: string;
}

type ResultCallback = (transcript: string, isFinal: boolean) => void;
type ErrorCallback = (error: SpeechError) => void;

// Extend Window to include vendor-prefixed SpeechRecognition
declare global {
  interface Window {
    SpeechRecognition?: typeof SpeechRecognition;
    webkitSpeechRecognition?: typeof SpeechRecognition;
  }
}

export class SpeechRecognizer {
  private recognition: SpeechRecognition | null = null;
  private resultCallback: ResultCallback | null = null;
  private errorCallback: ErrorCallback | null = null;
  private _listening = false;

  isSupported(): boolean {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  onResult(callback: ResultCallback): void {
    this.resultCallback = callback;
  }

  onError(callback: ErrorCallback): void {
    this.errorCallback = callback;
  }

  startListening(language: 'zh' | 'en' = 'zh'): void {
    if (!this.isSupported()) {
      this._emitError({
        code: 'not_supported',
        message: '您的瀏覽器不支援語音輸入',
      });
      return;
    }

    if (this._listening) {
      this.stopListening();
    }

    const SpeechRecognitionImpl =
      window.SpeechRecognition ?? window.webkitSpeechRecognition!;

    this.recognition = new SpeechRecognitionImpl();
    this.recognition.lang = language === 'zh' ? 'zh-TW' : 'en-US';
    this.recognition.interimResults = true;
    this.recognition.continuous = false;
    this.recognition.maxAlternatives = 1;

    this.recognition.onresult = (event: SpeechRecognitionEvent) => {
      const result = event.results[event.results.length - 1];
      const transcript = result[0].transcript;
      const isFinal = result.isFinal;
      this.resultCallback?.(transcript, isFinal);
    };

    this.recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      this._listening = false;
      switch (event.error) {
        case 'not-allowed':
        case 'service-not-allowed':
          this._emitError({ code: 'no_permission', message: '請允許麥克風存取權限' });
          break;
        case 'network':
          this._emitError({ code: 'network_error', message: '語音識別服務暫時不可用' });
          break;
        case 'no-speech':
          this._emitError({ code: 'no_speech', message: '未偵測到語音，請重試' });
          break;
        default:
          this._emitError({ code: 'no_speech', message: `語音識別錯誤：${event.error}` });
      }
    };

    this.recognition.onend = () => {
      this._listening = false;
    };

    try {
      this.recognition.start();
      this._listening = true;
    } catch (err: unknown) {
      this._listening = false;
      const message = err instanceof Error ? err.message : String(err);
      this._emitError({ code: 'no_permission', message });
    }
  }

  stopListening(): void {
    if (this.recognition && this._listening) {
      try {
        this.recognition.stop();
      } catch {
        // ignore errors on stop
      }
      this._listening = false;
    }
  }

  get listening(): boolean {
    return this._listening;
  }

  private _emitError(error: SpeechError): void {
    this.errorCallback?.(error);
  }
}
