import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { AccessLog } from '../../types';

// ============================================================
// AccessLogStore — 存取日誌持久化儲存
// ============================================================

const DATA_DIR = path.resolve(__dirname, '../../../data');
const ACCESS_LOG_FILE = path.join(DATA_DIR, 'access-logs.json');

interface AccessLogStore_File {
  logs: AccessLog[];
}

export interface AccessLogFilter {
  from?: Date;
  to?: Date;
  phoneNumber?: string;
}

export class AccessLogStore {
  private readonly filePath: string;

  constructor(filePath: string = ACCESS_LOG_FILE) {
    this.filePath = filePath;
    this._ensureDataDir();
  }

  /**
   * 記錄一筆存取日誌
   */
  async log(entry: Omit<AccessLog, 'id'>): Promise<void> {
    const store = this._load();
    const record: AccessLog = {
      id: uuidv4(),
      ...entry,
    };
    store.logs.push(record);
    this._save(store);
  }

  /**
   * 查詢存取日誌，支援按時間範圍與電話號碼篩選
   */
  async query(filter?: AccessLogFilter): Promise<AccessLog[]> {
    const store = this._load();
    let results = store.logs;

    if (filter) {
      if (filter.from) {
        const from = filter.from;
        results = results.filter((log) => new Date(log.timestamp) >= from);
      }
      if (filter.to) {
        const to = filter.to;
        results = results.filter((log) => new Date(log.timestamp) <= to);
      }
      if (filter.phoneNumber) {
        const phone = filter.phoneNumber;
        results = results.filter((log) => log.phoneNumber === phone);
      }
    }

    return results.map((log) => ({
      ...log,
      timestamp: new Date(log.timestamp),
    }));
  }

  /**
   * 清除指定時間點之前的日誌
   */
  async clear(before: Date): Promise<void> {
    const store = this._load();
    store.logs = store.logs.filter((log) => new Date(log.timestamp) >= before);
    this._save(store);
  }

  // --------------- Private Helpers ---------------

  private _ensureDataDir(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private _load(): AccessLogStore_File {
    if (!fs.existsSync(this.filePath)) {
      return { logs: [] };
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      return JSON.parse(raw) as AccessLogStore_File;
    } catch {
      return { logs: [] };
    }
  }

  private _save(store: AccessLogStore_File): void {
    this._ensureDataDir();
    fs.writeFileSync(this.filePath, JSON.stringify(store, null, 2), 'utf-8');
  }
}
