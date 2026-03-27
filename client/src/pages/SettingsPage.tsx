// ============================================================
// SettingsPage — app configuration
// ============================================================

import { useState, useEffect } from 'react';

const SETTINGS_KEY = 'app_settings_v1';

interface AppSettings {
  nluProvider: 'rule-based' | 'llm';
  ollamaUrl: string;
  openaiKey: string;
  healthCheckInterval: number;
  offlineThreshold: number;
  connectionLimit: number;
}

const DEFAULT_SETTINGS: AppSettings = {
  nluProvider: 'rule-based',
  ollamaUrl: 'http://localhost:11434',
  openaiKey: '',
  healthCheckInterval: 15,
  offlineThreshold: 30,
  connectionLimit: 10,
};

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) as Partial<AppSettings> };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSaved(false);
  }, [settings]);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    setSaved(true);
  };

  return (
    <div className="flex-1 p-6 overflow-auto max-w-xl">
      <h1 className="text-2xl font-bold text-white mb-6">Settings</h1>

      <Section title="NLU Provider">
        <RadioGroup
          value={settings.nluProvider}
          options={[
            { value: 'rule-based', label: 'Rule-Based (default)' },
            { value: 'llm', label: 'LLM (Ollama / OpenAI)' },
          ]}
          onChange={(v) => update('nluProvider', v as AppSettings['nluProvider'])}
        />
        {settings.nluProvider === 'llm' && (
          <div className="mt-3 flex flex-col gap-2">
            <LabeledInput
              label="Ollama URL"
              value={settings.ollamaUrl}
              onChange={(v) => update('ollamaUrl', v)}
            />
            <LabeledInput
              label="OpenAI API Key"
              value={settings.openaiKey}
              type="password"
              onChange={(v) => update('openaiKey', v)}
            />
          </div>
        )}
      </Section>

      <Section title="Health Monitor">
        <LabeledInput
          label="Check Interval (s)"
          value={String(settings.healthCheckInterval)}
          type="number"
          onChange={(v) => update('healthCheckInterval', Number(v))}
        />
        <LabeledInput
          label="Offline Threshold (s)"
          value={String(settings.offlineThreshold)}
          type="number"
          onChange={(v) => update('offlineThreshold', Number(v))}
        />
      </Section>

      <Section title="Connection">
        <LabeledInput
          label="Max Concurrent Connections"
          value={String(settings.connectionLimit)}
          type="number"
          onChange={(v) => update('connectionLimit', Number(v))}
        />
      </Section>

      <button
        onClick={handleSave}
        className="bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2 rounded-lg text-sm"
      >
        Save Settings
      </button>
      {saved && <span className="ml-3 text-green-400 text-sm">Saved ✓</span>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-gray-800 rounded-xl p-4 mb-4">
      <h2 className="text-white font-semibold mb-3">{title}</h2>
      {children}
    </div>
  );
}

function LabeledInput({
  label, value, type = 'text', onChange,
}: {
  label: string; value: string; type?: string; onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <label className="text-gray-400 text-sm w-44 shrink-0">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 bg-gray-700 text-white text-sm rounded-lg px-3 py-1.5 outline-none focus:ring-1 focus:ring-indigo-500"
      />
    </div>
  );
}

function RadioGroup({
  value, options, onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {options.map((opt) => (
        <label key={opt.value} className="flex items-center gap-2 cursor-pointer">
          <input
            type="radio"
            value={opt.value}
            checked={value === opt.value}
            onChange={() => onChange(opt.value)}
            className="accent-indigo-500"
          />
          <span className="text-gray-300 text-sm">{opt.label}</span>
        </label>
      ))}
    </div>
  );
}
