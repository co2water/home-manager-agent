import * as fs from 'fs/promises';
import * as path from 'path';
import { DeviceRegistry } from '../../registry/DeviceRegistry';
import { ResolveResult } from '../../types';

// ============================================================
// DeviceNameResolver — 名稱模糊匹配
// ============================================================

interface AliasStore {
  aliases: Record<string, string[]>; // deviceId -> alias[]
}

const DEFAULT_ALIAS_PATH = path.resolve(__dirname, '../../../../data/device-aliases.json');

export class DeviceNameResolver {
  private readonly registry: DeviceRegistry;
  private readonly aliasFilePath: string;

  constructor(registry: DeviceRegistry, aliasFilePath: string = DEFAULT_ALIAS_PATH) {
    this.registry = registry;
    this.aliasFilePath = aliasFilePath;
  }

  // ---- Public API ----

  async resolve(deviceName: string): Promise<ResolveResult> {
    if (!deviceName || !deviceName.trim()) {
      return { matched: false, candidates: [] };
    }

    const query = deviceName.trim().toLowerCase();
    const profiles = await this.registry.loadAll();
    const aliasStore = await this._loadAliases();

    interface Candidate { deviceId: string; name: string; score: number }
    const candidates: Candidate[] = [];

    for (const profile of profiles) {
      const nameLower = profile.name.toLowerCase();
      const aliases = (aliasStore.aliases[profile.id] ?? []).map((a) => a.toLowerCase());

      // Exact match (name or alias)
      if (nameLower === query || aliases.includes(query)) {
        return { matched: true, deviceId: profile.id, candidates: [] };
      }

      // Partial / substring match
      let score = 0;
      if (nameLower.includes(query) || query.includes(nameLower)) {
        score = Math.max(
          query.length > 0 ? nameLower.length / Math.max(nameLower.length, query.length) : 0,
          query.length > 0 ? query.length / Math.max(nameLower.length, query.length) : 0,
        ) * 0.8;
      }

      // Alias partial match
      for (const alias of aliases) {
        if (alias.includes(query) || query.includes(alias)) {
          const aliasScore =
            Math.max(
              alias.length / Math.max(alias.length, query.length),
              query.length / Math.max(alias.length, query.length),
            ) * 0.75;
          score = Math.max(score, aliasScore);
        }
      }

      if (score > 0) {
        candidates.push({ deviceId: profile.id, name: profile.name, score });
      }
    }

    // Sort by score descending
    candidates.sort((a, b) => b.score - a.score);

    if (candidates.length === 1 && candidates[0].score >= 0.7) {
      return { matched: true, deviceId: candidates[0].deviceId, candidates };
    }

    if (candidates.length > 0) {
      return { matched: false, candidates };
    }

    return { matched: false, candidates: [] };
  }

  async registerAlias(deviceId: string, alias: string): Promise<void> {
    const store = await this._loadAliases();
    if (!store.aliases[deviceId]) {
      store.aliases[deviceId] = [];
    }
    const normalized = alias.trim();
    if (normalized && !store.aliases[deviceId].includes(normalized)) {
      store.aliases[deviceId].push(normalized);
    }
    await this._saveAliases(store);
  }

  async listAliases(deviceId: string): Promise<string[]> {
    const store = await this._loadAliases();
    return store.aliases[deviceId] ?? [];
  }

  // ---- Private helpers ----

  private async _loadAliases(): Promise<AliasStore> {
    try {
      const raw = await fs.readFile(this.aliasFilePath, 'utf-8');
      return JSON.parse(raw) as AliasStore;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return { aliases: {} };
      }
      throw err;
    }
  }

  private async _saveAliases(store: AliasStore): Promise<void> {
    const dir = path.dirname(this.aliasFilePath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(this.aliasFilePath, JSON.stringify(store, null, 2), 'utf-8');
  }
}
