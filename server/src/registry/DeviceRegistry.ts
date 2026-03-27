import * as fs from 'fs/promises';
import * as path from 'path';
import { ConnectionProfile, DeviceStatus } from '../types';

interface RegistryFile {
  version: string;
  profiles: ConnectionProfile[];
}

const DEFAULT_DATA_PATH = path.resolve(__dirname, '../../../data/devices.json');

export class DeviceRegistry {
  private readonly filePath: string;

  constructor(filePath: string = DEFAULT_DATA_PATH) {
    this.filePath = filePath;
  }

  private async readFile(): Promise<RegistryFile> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8');
      return JSON.parse(raw) as RegistryFile;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return { version: '1.0', profiles: [] };
      }
      throw err;
    }
  }

  private async writeFile(data: RegistryFile): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  async save(profile: ConnectionProfile): Promise<void> {
    const data = await this.readFile();
    const idx = data.profiles.findIndex((p) => p.id === profile.id);
    if (idx >= 0) {
      data.profiles[idx] = profile;
    } else {
      data.profiles.push(profile);
    }
    await this.writeFile(data);
  }

  async load(deviceId: string): Promise<ConnectionProfile | null> {
    const data = await this.readFile();
    return data.profiles.find((p) => p.id === deviceId) ?? null;
  }

  async loadAll(): Promise<ConnectionProfile[]> {
    const data = await this.readFile();
    return data.profiles;
  }

  async delete(deviceId: string): Promise<ConnectionProfile | null> {
    const data = await this.readFile();
    const idx = data.profiles.findIndex((p) => p.id === deviceId);
    if (idx < 0) return null;
    const [removed] = data.profiles.splice(idx, 1);
    await this.writeFile(data);
    return removed;
  }

  async updateStatus(deviceId: string, status: DeviceStatus): Promise<void> {
    const data = await this.readFile();
    const profile = data.profiles.find((p) => p.id === deviceId);
    if (!profile) return;
    profile.status = status;
    await this.writeFile(data);
  }
}
