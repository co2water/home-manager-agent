import * as fs from 'fs';
import * as path from 'path';
import { WhitelistEntry } from '../../types';

// ============================================================
// WhatsAppWhitelistManager — 白名單 CRUD 管理
// ============================================================

const DATA_DIR = path.resolve(__dirname, '../../../data');
const WHITELIST_FILE = path.join(DATA_DIR, 'whatsapp-whitelist.json');

interface WhitelistStore {
  numbers: WhitelistEntry[];
}

export class WhatsAppWhitelistManager {
  private readonly filePath: string;

  constructor(filePath: string = WHITELIST_FILE) {
    this.filePath = filePath;
    this._ensureDataDir();
  }

  /**
   * 新增電話號碼至白名單（國際格式，如 +886912345678）
   */
  async addNumber(phoneNumber: string, label?: string, addedBy = 'system'): Promise<void> {
    const store = this._load();
    const exists = store.numbers.some((e) => e.phoneNumber === phoneNumber);
    if (!exists) {
      store.numbers.push({
        phoneNumber,
        label,
        addedAt: new Date(),
        addedBy,
      });
      this._save(store);
    }
  }

  /**
   * 從白名單移除電話號碼
   */
  async removeNumber(phoneNumber: string): Promise<void> {
    const store = this._load();
    store.numbers = store.numbers.filter((e) => e.phoneNumber !== phoneNumber);
    this._save(store);
  }

  /**
   * 檢查電話號碼是否在白名單中
   */
  async isWhitelisted(phoneNumber: string): Promise<boolean> {
    const store = this._load();
    return store.numbers.some((e) => e.phoneNumber === phoneNumber);
  }

  /**
   * 列出所有白名單電話號碼
   */
  async listNumbers(): Promise<string[]> {
    const store = this._load();
    return store.numbers.map((e) => e.phoneNumber);
  }

  /**
   * 列出完整白名單條目（含 label、addedAt 等）
   */
  async listEntries(): Promise<WhitelistEntry[]> {
    const store = this._load();
    return [...store.numbers];
  }

  // --------------- Private Helpers ---------------

  private _ensureDataDir(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private _load(): WhitelistStore {
    if (!fs.existsSync(this.filePath)) {
      return { numbers: [] };
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as WhitelistStore;
      // Deserialize Date fields
      parsed.numbers = parsed.numbers.map((e) => ({
        ...e,
        addedAt: new Date(e.addedAt),
      }));
      return parsed;
    } catch {
      return { numbers: [] };
    }
  }

  private _save(store: WhitelistStore): void {
    this._ensureDataDir();
    fs.writeFileSync(this.filePath, JSON.stringify(store, null, 2), 'utf-8');
  }
}
