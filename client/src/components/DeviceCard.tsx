// ============================================================
// DeviceCard — device status card with animations
// ============================================================

import { useState } from 'react';
import type { ConnectionProfile, DeviceStatus, IRDevice } from '../types';

interface DeviceCardProps {
  device: ConnectionProfile & { managedDevices?: IRDevice[] };
  onConnect?: (id: string) => void;
  onDelete?: (id: string) => void;
}

const STATUS_LABEL: Record<DeviceStatus, string> = {
  connected: 'Online',
  disconnected: 'Offline',
  offline: 'Offline',
  connecting: 'Connecting',
};

export function statusIndicatorClass(status: DeviceStatus): string {
  switch (status) {
    case 'connected':
      return 'bg-green-500 animate-pulse';
    case 'connecting':
      return 'bg-yellow-400 animate-pulse';
    case 'disconnected':
    case 'offline':
    default:
      return 'bg-red-500';
  }
}

export default function DeviceCard({ device, onConnect, onDelete }: DeviceCardProps) {
  const [expanded, setExpanded] = useState(false);
  const hasIRDevices = device.managedDevices && device.managedDevices.length > 0;

  return (
    <div className="bg-gray-800 rounded-xl p-4 flex flex-col gap-3 shadow">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusIndicatorClass(device.status)}`}
            data-testid="status-indicator"
            data-status={device.status}
          />
          <div className="min-w-0">
            <p className="text-white font-medium text-sm truncate">{device.name}</p>
            <p className="text-gray-400 text-xs capitalize">{device.type.replace(/_/g, ' ')}</p>
          </div>
        </div>
        <span className="text-xs text-gray-500 shrink-0">{device.connectionMethod}</span>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <span
          className={`px-2 py-0.5 rounded-full font-medium ${
            device.status === 'connected'
              ? 'bg-green-900 text-green-300'
              : device.status === 'connecting'
              ? 'bg-yellow-900 text-yellow-300'
              : 'bg-red-900 text-red-300'
          }`}
        >
          {STATUS_LABEL[device.status]}
        </span>
        {device.address && <span className="text-gray-500">{device.address}</span>}
      </div>

      {hasIRDevices && (
        <button
          onClick={() => setExpanded((v) => !v)}
          className="text-xs text-indigo-400 hover:text-indigo-300 text-left"
        >
          {expanded ? '▲ Hide' : '▼ Show'} IR Devices ({device.managedDevices!.length})
        </button>
      )}

      {expanded && hasIRDevices && (
        <ul className="pl-3 border-l border-gray-700 flex flex-col gap-1">
          {device.managedDevices!.map((ir) => (
            <li key={ir.id} className="text-xs text-gray-300">
              {ir.name} <span className="text-gray-500">({ir.category})</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2 mt-1">
        {onConnect && device.status !== 'connected' && (
          <button
            onClick={() => onConnect(device.id)}
            className="flex-1 text-xs bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg py-1.5 transition-colors"
          >
            Connect
          </button>
        )}
        {onDelete && (
          <button
            onClick={() => onDelete(device.id)}
            className="flex-1 text-xs bg-gray-700 hover:bg-red-700 text-gray-300 hover:text-white rounded-lg py-1.5 transition-colors"
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}
