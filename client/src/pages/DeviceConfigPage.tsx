// ============================================================
// DeviceConfigPage — read/write device config, export/import
// ============================================================

import { useEffect, useState, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';
import type { DeviceConfig, ConfigParameter } from '../types';

export default function DeviceConfigPage() {
  const { id } = useParams<{ id: string }>();
  const [config, setConfig] = useState<DeviceConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { addToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!id) return;
    api.get<DeviceConfig>(`/api/devices/${id}/config`)
      .then(setConfig)
      .catch(() => addToast({ type: 'error', message: 'Failed to load config' }))
      .finally(() => setLoading(false));
  }, [id, addToast]);

  const handleParamChange = (key: string, value: string) => {
    if (!config) return;
    setConfig({
      ...config,
      parameters: config.parameters.map((p) =>
        p.key === key ? { ...p, value: castValue(value, p.type) } : p,
      ),
    });
  };

  const handleSave = async () => {
    if (!id || !config) return;
    setSaving(true);
    try {
      await api.put(`/api/devices/${id}/config`, config);
      addToast({ type: 'success', message: 'Config saved' });
    } catch {
      addToast({ type: 'error', message: 'Failed to save config' });
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    if (!id) return;
    try {
      const json = await api.get<string>(`/api/devices/${id}/config/export`);
      const blob = new Blob([typeof json === 'string' ? json : JSON.stringify(json, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `device-${id}-config.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      addToast({ type: 'error', message: 'Export failed' });
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    try {
      const text = await file.text();
      await api.post(`/api/devices/${id}/config/import`, { json: text });
      const updated = await api.get<DeviceConfig>(`/api/devices/${id}/config`);
      setConfig(updated);
      addToast({ type: 'success', message: 'Config imported' });
    } catch {
      addToast({ type: 'error', message: 'Import failed' });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  if (loading) return <div className="flex-1 p-6 text-gray-400">Loading…</div>;
  if (!config) return <div className="flex-1 p-6 text-gray-400">Config not available.</div>;

  return (
    <div className="flex-1 p-6 overflow-auto max-w-2xl">
      <h1 className="text-2xl font-bold text-white mb-6">Device Config</h1>

      <div className="flex gap-2 mb-6">
        <button onClick={handleExport} className="text-sm bg-gray-700 hover:bg-gray-600 text-white px-3 py-1.5 rounded-lg">
          Export JSON
        </button>
        <button onClick={() => fileRef.current?.click()} className="text-sm bg-gray-700 hover:bg-gray-600 text-white px-3 py-1.5 rounded-lg">
          Import JSON
        </button>
        <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleImport} />
      </div>

      <div className="flex flex-col gap-3 mb-6">
        {config.parameters.map((p) => (
          <ParameterRow key={p.key} param={p} onChange={handleParamChange} />
        ))}
      </div>

      <button
        onClick={handleSave}
        disabled={saving}
        className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-5 py-2 rounded-lg text-sm"
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}

function ParameterRow({ param, onChange }: { param: ConfigParameter; onChange: (key: string, value: string) => void }) {
  return (
    <div className="bg-gray-800 rounded-lg px-4 py-3 flex items-center gap-4">
      <label className="text-gray-300 text-sm w-40 shrink-0">{param.label ?? param.key}</label>
      {param.type === 'boolean' ? (
        <input
          type="checkbox"
          checked={Boolean(param.value)}
          disabled={!param.writable}
          onChange={(e) => onChange(param.key, String(e.target.checked))}
          className="w-4 h-4"
        />
      ) : (
        <input
          type={param.type === 'number' ? 'number' : 'text'}
          value={String(param.value)}
          disabled={!param.writable}
          onChange={(e) => onChange(param.key, e.target.value)}
          className="flex-1 bg-gray-700 text-white text-sm rounded px-3 py-1.5 disabled:opacity-50"
        />
      )}
    </div>
  );
}

function castValue(raw: string, type: ConfigParameter['type']): string | number | boolean {
  if (type === 'number') return Number(raw);
  if (type === 'boolean') return raw === 'true';
  return raw;
}
