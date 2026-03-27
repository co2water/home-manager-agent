// ============================================================
// ChatWorkspace — conversational device control
// ============================================================

import { useEffect, useState, useRef } from 'react';
import { api } from '../lib/api';
import { useWebSocket } from '../hooks/useWebSocket';
import { useToast } from '../components/Toast';
import { ChatSessionStore } from '../stores/ChatSessionStore';
import { SpeechRecognizer } from '../modules/SpeechRecognizer';
import type { ChatSession, ChatMessage, NLUResult } from '../types';

function generateId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function createSession(): ChatSession {
  return {
    id: generateId(),
    title: `Session ${new Date().toLocaleTimeString()}`,
    createdAt: new Date(),
    messages: [],
  };
}

export default function ChatWorkspace() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const { addToast } = useToast();
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognizerRef = useRef(new SpeechRecognizer());
  const speechSupported = recognizerRef.current.isSupported();

  // Load sessions from store on mount
  useEffect(() => {
    const stored = ChatSessionStore.loadAllSessions();
    if (stored.length > 0) {
      setSessions(stored);
      setActiveId(stored[stored.length - 1].id);
    } else {
      const s = createSession();
      setSessions([s]);
      setActiveId(s.id);
      ChatSessionStore.saveSession(s);
    }
  }, []);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [sessions, activeId]);

  // WebSocket streaming
  useWebSocket('chat:stream_chunk', ({ sessionId, chunk }) => {
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const msgs = [...s.messages];
        const last = msgs[msgs.length - 1];
        if (last && last.role === 'system') {
          msgs[msgs.length - 1] = { ...last, content: last.content + chunk };
        }
        return { ...s, messages: msgs };
      }),
    );
  });

  const activeSession = sessions.find((s) => s.id === activeId) ?? null;

  const addMessage = (sessionId: string, msg: ChatMessage) => {
    setSessions((prev) =>
      prev.map((s) => s.id === sessionId ? { ...s, messages: [...s.messages, msg] } : s),
    );
    ChatSessionStore.appendMessage(sessionId, msg);
  };

  const sendMessage = async (text: string) => {
    if (!text.trim() || !activeId) return;
    setSending(true);
    setInput('');

    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: text,
      timestamp: new Date(),
    };
    addMessage(activeId, userMsg);

    try {
      const result = await api.post<{ nluResult: NLUResult; executionResult: { success: boolean; message: string } | null }>(
        '/api/nlu/execute',
        { input: text, sessionId: activeId },
      );

      const sysMsg: ChatMessage = {
        id: generateId(),
        role: 'system',
        content: result.executionResult?.message ?? result.nluResult?.error?.message ?? 'No matching device found',
        timestamp: new Date(),
        deviceIntent: result.nluResult?.intent ?? undefined,
        executionResult: result.executionResult
          ? { success: result.executionResult.success, message: result.executionResult.message }
          : undefined,
      };
      addMessage(activeId, sysMsg);
    } catch {
      const errMsg: ChatMessage = {
        id: generateId(),
        role: 'system',
        content: 'Failed to process command. Please try again.',
        timestamp: new Date(),
      };
      addMessage(activeId, errMsg);
    } finally {
      setSending(false);
    }
  };

  const handleNewSession = () => {
    const s = createSession();
    setSessions((prev) => [...prev, s]);
    setActiveId(s.id);
    ChatSessionStore.saveSession(s);
  };

  const handleDeleteSession = (id: string) => {
    ChatSessionStore.deleteSession(id);
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeId === id) setActiveId(next[next.length - 1]?.id ?? null);
      return next;
    });
  };

  const handleVoice = () => {
    const rec = recognizerRef.current;
    if (listening) {
      rec.stopListening();
      setListening(false);
      return;
    }
    setSpeechError(null);
    rec.onResult((transcript, isFinal) => {
      setInput(transcript);
      if (isFinal) {
        setListening(false);
        sendMessage(transcript);
      }
    });
    rec.onError((err) => {
      setListening(false);
      if (err.code === 'no_permission') {
        setSpeechError('Microphone permission denied');
        addToast({ type: 'error', message: 'Please allow microphone access' });
      } else if (err.code === 'no_speech') {
        setSpeechError('No speech detected, please try again');
      } else {
        setSpeechError(err.message);
      }
    });
    rec.startListening('en');
    setListening(true);
  };

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Session sidebar */}
      <div className="w-48 bg-gray-800 flex flex-col py-4 px-2 gap-1 shrink-0 border-r border-gray-700">
        <button
          onClick={handleNewSession}
          className="text-xs bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg py-1.5 px-2 mb-2"
        >
          + New Session
        </button>
        {sessions.map((s) => (
          <div
            key={s.id}
            className={`flex items-center gap-1 rounded-lg px-2 py-1.5 cursor-pointer group ${
              s.id === activeId ? 'bg-gray-700' : 'hover:bg-gray-700'
            }`}
            onClick={() => setActiveId(s.id)}
          >
            <span className="flex-1 text-xs text-gray-300 truncate">{s.title}</span>
            <button
              onClick={(e) => { e.stopPropagation(); handleDeleteSession(s.id); }}
              className="text-gray-600 hover:text-red-400 opacity-0 group-hover:opacity-100 text-xs"
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
          {activeSession?.messages.map((msg) => (
            <ChatBubble key={msg.id} message={msg} />
          ))}
          <div ref={bottomRef} />
        </div>

        {speechError && (
          <div className="px-4 py-2 text-xs text-red-400 bg-red-900/20">{speechError}</div>
        )}

        <div className="p-4 border-t border-gray-700 flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendMessage(input)}
            placeholder="Type a command…"
            className="flex-1 bg-gray-800 text-white text-sm rounded-lg px-4 py-2 outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {speechSupported && (
            <button
              onClick={handleVoice}
              className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                listening ? 'bg-red-600 text-white animate-pulse' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title={listening ? 'Stop listening' : 'Voice input'}
            >
              🎤
            </button>
          )}
          <button
            onClick={() => sendMessage(input)}
            disabled={sending || !input.trim()}
            className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm px-4 py-2 rounded-lg"
          >
            {sending ? '…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-xs lg:max-w-md rounded-2xl px-4 py-2 text-sm ${
          isUser ? 'bg-indigo-600 text-white' : 'bg-gray-800 text-gray-200'
        }`}
      >
        <p>{message.content}</p>
        {message.deviceIntent && (
          <div className="mt-1 text-xs opacity-70">
            Intent: {message.deviceIntent.action} → {message.deviceIntent.targetDeviceName}
          </div>
        )}
        {message.executionResult && (
          <div className={`mt-1 text-xs ${message.executionResult.success ? 'text-green-300' : 'text-red-300'}`}>
            {message.executionResult.success ? '✓' : '✗'} {message.executionResult.message}
          </div>
        )}
      </div>
    </div>
  );
}
