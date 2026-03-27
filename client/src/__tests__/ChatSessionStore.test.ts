// ============================================================
// ChatSessionStore tests
// ============================================================

import { ChatSessionStore } from '../stores/ChatSessionStore';
import type { ChatSession, ChatMessage } from '../types';

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
    get length() { return Object.keys(store).length; },
    key: (i: number) => Object.keys(store)[i] ?? null,
  };
})();

Object.defineProperty(global, 'localStorage', { value: localStorageMock });

function makeSession(id: string): ChatSession {
  return {
    id,
    title: `Session ${id}`,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    messages: [],
  };
}

function makeMessage(id: string): ChatMessage {
  return {
    id,
    role: 'user',
    content: `Message ${id}`,
    timestamp: new Date('2024-01-01T00:01:00Z'),
  };
}

beforeEach(() => {
  localStorageMock.clear();
});

describe('ChatSessionStore', () => {
  describe('saveSession / loadSession', () => {
    it('saves and loads a session', () => {
      const s = makeSession('s1');
      ChatSessionStore.saveSession(s);
      const loaded = ChatSessionStore.loadSession('s1');
      expect(loaded).not.toBeNull();
      expect(loaded!.id).toBe('s1');
      expect(loaded!.title).toBe('Session s1');
    });

    it('returns null for unknown sessionId', () => {
      expect(ChatSessionStore.loadSession('nonexistent')).toBeNull();
    });

    it('updates existing session on re-save', () => {
      const s = makeSession('s1');
      ChatSessionStore.saveSession(s);
      ChatSessionStore.saveSession({ ...s, title: 'Updated' });
      const loaded = ChatSessionStore.loadSession('s1');
      expect(loaded!.title).toBe('Updated');
    });
  });

  describe('loadAllSessions', () => {
    it('returns empty array when no sessions', () => {
      expect(ChatSessionStore.loadAllSessions()).toEqual([]);
    });

    it('returns all saved sessions', () => {
      ChatSessionStore.saveSession(makeSession('a'));
      ChatSessionStore.saveSession(makeSession('b'));
      const all = ChatSessionStore.loadAllSessions();
      expect(all).toHaveLength(2);
      expect(all.map((s) => s.id).sort()).toEqual(['a', 'b']);
    });
  });

  describe('deleteSession', () => {
    it('removes a session', () => {
      ChatSessionStore.saveSession(makeSession('s1'));
      ChatSessionStore.deleteSession('s1');
      expect(ChatSessionStore.loadSession('s1')).toBeNull();
    });

    it('does not throw when deleting non-existent session', () => {
      expect(() => ChatSessionStore.deleteSession('ghost')).not.toThrow();
    });

    it('only removes the targeted session', () => {
      ChatSessionStore.saveSession(makeSession('a'));
      ChatSessionStore.saveSession(makeSession('b'));
      ChatSessionStore.deleteSession('a');
      expect(ChatSessionStore.loadSession('a')).toBeNull();
      expect(ChatSessionStore.loadSession('b')).not.toBeNull();
    });
  });

  describe('appendMessage', () => {
    it('appends a message to an existing session', () => {
      ChatSessionStore.saveSession(makeSession('s1'));
      const msg = makeMessage('m1');
      ChatSessionStore.appendMessage('s1', msg);
      const loaded = ChatSessionStore.loadSession('s1');
      expect(loaded!.messages).toHaveLength(1);
      expect(loaded!.messages[0].id).toBe('m1');
    });

    it('does not throw when session does not exist', () => {
      expect(() => ChatSessionStore.appendMessage('ghost', makeMessage('m1'))).not.toThrow();
    });

    it('appends multiple messages in order', () => {
      ChatSessionStore.saveSession(makeSession('s1'));
      ChatSessionStore.appendMessage('s1', makeMessage('m1'));
      ChatSessionStore.appendMessage('s1', makeMessage('m2'));
      const loaded = ChatSessionStore.loadSession('s1');
      expect(loaded!.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
    });
  });

  describe('quota exceeded handling', () => {
    it('handles QuotaExceededError gracefully without throwing', () => {
      // Fill with sessions first
      ChatSessionStore.saveSession(makeSession('old1'));
      ChatSessionStore.saveSession(makeSession('old2'));

      // Override setItem to throw quota error once
      let callCount = 0;
      const originalSetItem = localStorageMock.setItem.bind(localStorageMock);
      jest.spyOn(localStorageMock, 'setItem').mockImplementation((key, value) => {
        callCount++;
        if (callCount === 1) {
          const err = new DOMException('QuotaExceededError');
          Object.defineProperty(err, 'name', { value: 'QuotaExceededError' });
          Object.defineProperty(err, 'code', { value: 22 });
          throw err;
        }
        originalSetItem(key, value);
      });

      expect(() => ChatSessionStore.saveSession(makeSession('new1'))).not.toThrow();
      jest.restoreAllMocks();
    });
  });

  describe('Date revival', () => {
    it('revives createdAt as Date object', () => {
      ChatSessionStore.saveSession(makeSession('s1'));
      const loaded = ChatSessionStore.loadSession('s1');
      expect(loaded!.createdAt).toBeInstanceOf(Date);
    });

    it('revives message timestamps as Date objects', () => {
      ChatSessionStore.saveSession(makeSession('s1'));
      ChatSessionStore.appendMessage('s1', makeMessage('m1'));
      const loaded = ChatSessionStore.loadSession('s1');
      expect(loaded!.messages[0].timestamp).toBeInstanceOf(Date);
    });
  });
});
