// ============================================================
// ChatSessionStore — localStorage-backed session persistence
// ============================================================

import type { ChatSession, ChatMessage } from '../types';

const STORAGE_KEY = 'chat_sessions_v1';

function readStorage(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatSession[];
    // Revive Date fields
    return parsed.map((s) => ({
      ...s,
      createdAt: new Date(s.createdAt),
      messages: s.messages.map((m) => ({ ...m, timestamp: new Date(m.timestamp) })),
    }));
  } catch {
    return [];
  }
}

function writeStorage(sessions: ChatSession[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch (e) {
    // localStorage quota exceeded — remove oldest session and retry once
    if (e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22)) {
      try {
        const existing = readStorage();
        if (existing.length > 0) {
          existing.shift(); // remove oldest
          localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
        }
      } catch {
        // give up silently
      }
    }
  }
}

export const ChatSessionStore = {
  saveSession(session: ChatSession): void {
    const sessions = readStorage();
    const idx = sessions.findIndex((s) => s.id === session.id);
    if (idx >= 0) {
      sessions[idx] = session;
    } else {
      sessions.push(session);
    }
    writeStorage(sessions);
  },

  loadSession(sessionId: string): ChatSession | null {
    return readStorage().find((s) => s.id === sessionId) ?? null;
  },

  loadAllSessions(): ChatSession[] {
    return readStorage();
  },

  deleteSession(sessionId: string): void {
    const sessions = readStorage().filter((s) => s.id !== sessionId);
    writeStorage(sessions);
  },

  appendMessage(sessionId: string, message: ChatMessage): void {
    const sessions = readStorage();
    const session = sessions.find((s) => s.id === sessionId);
    if (session) {
      session.messages.push(message);
      writeStorage(sessions);
    }
  },
};
