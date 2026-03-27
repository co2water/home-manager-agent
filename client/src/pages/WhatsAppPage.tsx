// ============================================================
// WhatsAppPage — WhatsApp channel management
// ============================================================

import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useWebSocketMulti } from '../hooks/useWebSocket';
import { useToast } from '../components/Toast';
import type { WhatsAppConnectionStatus } from '../types';

const STATUS_STYLES: Record<WhatsAppConnectionStatus, string> = {
  connected: 'bg-green-900 text-green-300',
  disconnected: 'bg-red-900 text-red-300',
  connecting: 'bg-yellow-900 text-yellow-300',
  qr_pending: 'bg-blue-900 text-blue-300',
};

export default function WhatsAppPage() {
  const [status, setStatus] = useState<WhatsAppConnectionStatus>('disconnected');
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [whitelist, setWhitelist] = useState<string[]>([]);
  const [newNumber, setNewNumber] = useState('');
  const { addToast } = useToast();

  useEffect(() => {
    api.get<WhatsAppConnectionStatus>('/api/whatsapp/status').then(setStatus).catch(() => {});
    api.get<string[]>('/api/whatsapp/whitelist').then(setWhitelist).catch(() => {});
  }, []);

  useWebSocketMulti({
    'whatsapp:qr_ready': (qr: string) => { setQrCode(qr); setStatus('qr_pending'); },
    'whatsapp:connected': () => { setStatus('connected'); setQrCode(null); },
    'whatsapp:disconnected': () => { setStatus('disconnected'); },
  });

  const fetchQR = async () => {
    try {
      const qr = await api.get<string>('/api/whatsapp/qr');
      setQrCode(qr);
    } catch {
      addToast({ type: 'error', message: 'Failed to get QR code' });
    }
  };

  const addNumber = async () => {
    const num = newNumber.trim();
    if (!num) return;
    try {
      await api.post('/api/whatsapp/whitelist', { phoneNumber: num });
      setWhitelist((prev) => [...prev, num]);
      setNewNumber('');
    } catch {
      addToast({ type: 'error', message: 'Failed to add number' });
    }
  };

  const removeNumber = async (num: string) => {
    try {
      await api.delete(`/api/whatsapp/whitelist/${encodeURIComponent(num)}`);
      setWhitelist((prev) => prev.filter((n) => n !== num));
    } catch {
      addToast({ type: 'error', message: 'Failed to remove number' });
    }
  };

  return (
    <div className="flex-1 p-6 overflow-auto max-w-2xl">
      <h1 className="text-2xl font-bold text-white mb-6">WhatsApp</h1>

      {/* Status */}
      <div className="bg-gray-800 rounded-xl p-4 mb-6 flex items-center gap-4">
        <span className={`px-3 py-1 rounded-full text-sm font-medium ${STATUS_STYLES[status]}`}>
          {status.replace('_', ' ')}
        </span>
        {status === 'disconnected' && (
          <button onClick={fetchQR} className="text-sm bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg">
            Connect (Show QR)
          </button>
        )}
      </div>

      {/* QR Code */}
      {qrCode && (
        <div className="bg-gray-800 rounded-xl p-4 mb-6 flex flex-col items-center gap-3">
          <p className="text-gray-300 text-sm">Scan this QR code with WhatsApp</p>
          {qrCode.startsWith('data:') ? (
            <img src={qrCode} alt="WhatsApp QR Code" className="w-48 h-48 rounded" />
          ) : (
            <div className="bg-white p-4 rounded">
              <img src={`data:image/png;base64,${qrCode}`} alt="WhatsApp QR Code" className="w-40 h-40" />
            </div>
          )}
        </div>
      )}

      {/* Whitelist */}
      <div className="bg-gray-800 rounded-xl p-4">
        <h2 className="text-white font-semibold mb-3">Whitelist</h2>
        <div className="flex gap-2 mb-4">
          <input
            value={newNumber}
            onChange={(e) => setNewNumber(e.target.value)}
            placeholder="+886912345678"
            className="flex-1 bg-gray-700 text-white text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <button
            onClick={addNumber}
            className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-3 py-2 rounded-lg"
          >
            Add
          </button>
        </div>
        {whitelist.length === 0 ? (
          <p className="text-gray-500 text-sm">No numbers whitelisted.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {whitelist.map((num) => (
              <li key={num} className="flex items-center justify-between bg-gray-700 rounded-lg px-3 py-2">
                <span className="text-gray-200 text-sm">{num}</span>
                <button
                  onClick={() => removeNumber(num)}
                  className="text-gray-500 hover:text-red-400 text-sm"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
