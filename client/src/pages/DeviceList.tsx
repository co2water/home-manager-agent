// ============================================================
// DeviceList — list, scan, connect, delete devices
// ============================================================

import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useWebSocketMulti } from '../hooks/useWebSocket';
import { useToast } from '../components/Toast';
import DeviceCard from '../components/DeviceCard';
import type { ConnectionProfile, DiscoveredDevice, DeviceStatus } from '../types';

export default function DeviceList() {
  const [devices, setDevices] = useState<ConnectionProfile[]>([]);
  const [scanning, setScanning] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [noDevicesFound, setNoDevicesFound] = useState(false);
  const { addToast } = useToast();

  useEffect(() => {
    api.get<ConnectionProfile[]>('/api/devices')
      .then(setDevices)
      .catch(() => addToast({ type: 'error', message: 'Failed to load devices' }));
  }, [addToast]);

  // Countdown timer while scanning
  useEffect(() => {
    if (!scanning) return;
    setCountdown(30);
    const interval = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) { clearInterval(interval); return 0; }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [scanning]);

  useWebSocketMulti({
    'device:discovered': (device: DiscoveredDevice) => {
      setNoDevicesFound(false);
      setDevices((prev) => {
        if (prev.find((d) => d.id === device.id)) return prev;
        return [...prev, { ...device, status: 'disconnected' as DeviceStatus }];
      });
    },
    'scan:timeout': () => {
      setScanning(false);
      setNoDevicesFound(true);
    },
  });

  const handleScan = async () => {
    try {
      setNoDevicesFound(false);
      setScanning(true);
      await api.post('/api/scan/start');
    } catch {
      setScanning(false);
      addToast({ type: 'error', message: 'Failed to start scan' });
    }
  };

  const handleConnect = async (id: string) => {
    try {
      setDevices((prev) => prev.map((d) => d.id === id ? { ...d, status: 'connecting' as DeviceStatus } : d));
      const device = devices.find((d) => d.id === id);
      await api.post(`/api/devices/${id}/connect`, { device });
      setDevices((prev) => prev.map((d) => d.id === id ? { ...d, status: 'connected' as DeviceStatus } : d));
    } catch {
      setDevices((prev) => prev.map((d) => d.id === id ? { ...d, status: 'disconnected' as DeviceStatus } : d));
      addToast({
        type: 'error',
        message: 'Connection failed',
        action: { label: 'Retry', onClick: () => handleConnect(id) },
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/api/devices/${id}`);
      setDevices((prev) => prev.filter((d) => d.id !== id));
    } catch {
      addToast({ type: 'error', message: 'Failed to delete device' });
    }
  };

  return (
    <div className="flex-1 p-6 overflow-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-white">Devices</h1>
        <button
          onClick={handleScan}
          disabled={scanning}
          className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm px-4 py-2 rounded-lg transition-colors"
        >
          {scanning ? `Scanning… (${countdown}s)` : 'Scan'}
        </button>
      </div>

      {scanning && (
        <div className="mb-4 flex items-center gap-3 bg-gray-800 rounded-lg px-4 py-3">
          <span className="w-3 h-3 rounded-full bg-indigo-500 animate-pulse" />
          <span className="text-gray-300 text-sm">Scanning for devices… refreshing in {countdown}s</span>
        </div>
      )}

      {noDevicesFound && (
        <div className="mb-4 bg-gray-800 rounded-lg px-4 py-3 text-gray-400 text-sm">
          No devices found. Make sure your devices are powered on and connected to the same network.
        </div>
      )}

      {devices.length === 0 && !scanning ? (
        <p className="text-gray-500 text-sm">No devices. Click Scan to discover devices.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {devices.map((d) => (
            <DeviceCard
              key={d.id}
              device={d}
              onConnect={handleConnect}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
