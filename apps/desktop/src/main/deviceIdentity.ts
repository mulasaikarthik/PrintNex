import { randomBytes } from 'node:crypto';
import os from 'node:os';
import type { DeviceIdentity, DeviceRecordStore } from './cloud';
import { readJsonFile, writeJsonFile } from './jsonFile';

interface DeviceFile {
  installationId: string;
  deviceId: string | null;
}

/**
 * A random id created on first start and kept in the user's app data. It is
 * not a hardware fingerprint. Reinstalling keeps it (app data survives), so
 * the same PC is recognised. Trials are tied to the account on the server,
 * never to this id.
 */
export class DeviceFileStore implements DeviceRecordStore {
  private data: DeviceFile;

  constructor(private readonly filePath: string) {
    const loaded = readJsonFile<DeviceFile>(filePath, { installationId: '', deviceId: null });
    if (!/^[a-f0-9]{32}$/.test(loaded.installationId)) {
      loaded.installationId = randomBytes(16).toString('hex');
      loaded.deviceId = null;
      writeJsonFile(filePath, loaded);
    }
    this.data = loaded;
  }

  get installationId(): string {
    return this.data.installationId;
  }

  getDeviceId(): string | null {
    return this.data.deviceId;
  }

  setDeviceId(id: string | null): void {
    if (this.data.deviceId === id) return;
    this.data = { ...this.data, deviceId: id };
    writeJsonFile(this.filePath, this.data);
  }
}

export function deviceIdentity(store: DeviceFileStore, appVersion: string): DeviceIdentity {
  const platform = process.platform === 'win32' || process.platform === 'darwin' ? process.platform : 'linux';
  const name = (os.hostname() || 'Shop PC').replace(/[\u0000-\u001f]/g, '').slice(0, 80) || 'Shop PC';
  return { installationId: store.installationId, name, platform, appVersion: appVersion.slice(0, 32) };
}
