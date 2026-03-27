// ============================================================
// Dashboard — device overview with real-time stats
// ============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useWebSocketMulti } from '../hooks/useWebSocket';
import type { ConnectionProfile, DeviceStatus } from '../types';

export function calcStats(devices: ConnectionProfile[]) {
  const total = devices.length;
  const online = devices.filter((d) => d.status === 'connected').length;
  const offline = total - online;
  return { total, online, offline };
}

export default function Dashboard() {
  const [devices, setDevices] = useState<ConnectionProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<ConnectionProfile[]>('/api/devices')
      .then(setDevices)
      .catch(() => setDevices([]))
      .finally(() => setLoading(false));
  }, []);

  useWebSocketMulti({
    'device:status_changed': ({ deviceId, status }: { deviceId: string; status: DeviceStatus }) => {
      setDevices((prev) =>
        prev.map((d) => (d.id === deviceId ? { ...d, status } : d)),
      );
    },
    'device:discovered': (device) => {
      setDevices((prev) => {
        if (prev.find((d) => d.id === device.id)) return prev;
        return [...prev, { ...device, status: 'disconnected' as DeviceStatus, metadata: device.metadata }];
      });
    },
  });

  const { total, online, offline } = calcStats(devices);

  return (
    <div className="flex-1 p-6 overflow-auto">
      <h1 className="text-2xl font-bold text-white mb-6">Dashboard</h1>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <StatCard label="Total Devices" value={total} color="text-white" />
        <StatCard label="Online" value={online} color="text-green-400" />
        <StatCard label="Offline" value={offline} color="text-red-400" />
      </div>

      {/* Quick nav */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
        <QuickLink to="/devices" label="Devices" icon="⚡" />
        <QuickLink to="/chat" label="Chat" icon="💬" />
        <QuickLink to="/whatsapp" label="WhatsApp" icon="📱" />
        <QuickLink to="/settings" label="Settings" icon="⚙" />
      </div>

      {/* Device overview */}
      <h2 className="text-lg font-semibold text-gray-300 mb-3">Device Status</h2>
      {loading ? (
        <p className="text-gray-500 text-sm">Loading devices…</p>
      ) : devices.length === 0 ? (
        <p className="text-gray-500 text-sm">No devices found. <Link to="/devices" className="text-indigo-400 underline">Scan for devices</Link></p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {devices.map((d) => (
            <div key={d.id} className="bg-gray-800 rounded-lg px-4 py-3 flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  d.status === 'connected' ? 'bg-green-500 animate-pulse' :
                  d.status === 'connecting' ? 'bg-yellow-400 animate-pulse' : 'bg-red-500'
                }`}
              />
              <div className="min-w-0">
                <p className="text-white text-sm font-medium truncate">{d.name}</p>
                <p className="text-gray-400 text-xs capitalize">{d.type.replace(/_/g, ' ')}</p>
              </div>
              <span className="ml-auto text-xs text-gray-500 capitalize">{d.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-gray-800 rounded-xl p-4">
      <p className="text-gray-400 text-xs mb-1">{label}</p>
      <p className={`text-3xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

function QuickLink({ to, label, icon }: { to: string; label: string; icon: string }) {
  return (
    <Link
      to={to}
      className="bg-gray-800 hover:bg-gray-700 rounded-xl p-4 flex items-center gap-3 transition-colors"
    >
      <span className="text-xl">{icon}</span>
      <span className="text-white text-sm font-medium">{label}</span>
    </Link>
  );
}
