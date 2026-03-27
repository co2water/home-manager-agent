// ============================================================
// IRControlPage — IR device control interface
// ============================================================

import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useWebSocket } from '../hooks/useWebSocket';
import { useToast } from '../components/Toast';
import type { IRDevice, IRCommand, DeviceStatus } from '../types';

export default function IRControlPage() {
  const { id: bridgeId } = useParams<{ id: string }>();
  const [irDevices, setIRDevices] = useState<IRDevice[]>([]);
  const [bridgeOffline, setBridgeOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  useEffect(() => {
    if (!bridgeId) return;
    api.get<IRDevice[]>(`/api/ir/${bridgeId}/devices`)
      .then((devices) => { setIRDevices(devices); setBridgeOffline(false); })
      .catch(() => setBridgeOffline(true))
      .finally(() => setLoading(false));
  }, [bridgeId]);

  useWebSocket('device:status_changed', ({ deviceId, status }: { deviceId: string; status: DeviceStatus }) => {
    if (deviceId === bridgeId) {
      setBridgeOffline(status === 'offline' || status === 'disconnected');
    }
  });

  const sendCommand = async (deviceId: string, action: string) => {
    if (!bridgeId) return;
    const command: IRCommand = { deviceId, action };
    try {
      await api.post(`/api/ir/${bridgeId}/command`, command);
      addToast({ type: 'success', message: `Command "${action}" sent` });
    } catch {
      addToast({
        type: 'error',
        message: `Failed to send "${action}"`,
        action: { label: 'Retry', onClick: () => sendCommand(deviceId, action) },
      });
    }
  };

  if (loading) return <div className="flex-1 p-6 text-gray-400">Loading…</div>;

  return (
    <div className="flex-1 p-6 overflow-auto">
      <h1 className="text-2xl font-bold text-white mb-4">IR Control</h1>

      {bridgeOffline && (
        <div className="mb-4 bg-red-900/40 border border-red-700 rounded-lg px-4 py-3 text-red-300 text-sm">
          IR Bridge Offline — commands may not be sent, but controls are preserved.
        </div>
      )}

      {irDevices.length === 0 ? (
        <p className="text-gray-500 text-sm">No IR devices found for this bridge.</p>
      ) : (
        <div className="flex flex-col gap-6">
          {irDevices.map((device) => (
            <div key={device.id} className="bg-gray-800 rounded-xl p-4">
              <h2 className="text-white font-semibold mb-1">{device.name}</h2>
              <p className="text-gray-400 text-xs mb-3 capitalize">{device.category.replace(/_/g, ' ')}</p>
              <div className="flex flex-wrap gap-2">
                {device.controlInterface.buttons.map((btn) => (
                  <button
                    key={btn.id}
                    onClick={() => sendCommand(device.id, btn.action)}
                    className="bg-gray-700 hover:bg-indigo-600 text-white text-sm px-3 py-2 rounded-lg transition-colors"
                  >
                    {btn.icon && <span className="mr-1">{btn.icon}</span>}
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
