import { app, type BrowserWindow } from 'electron';
import type { AppEvent, AppState, AuthState, Connectivity, ShopContext } from '../common/api';
import type { CloudService } from './cloud';
import type { ConnectivityMonitor } from './connectivity';
import type { JobPrinter } from './jobPrinter';
import type { PrinterSummary } from '../common/api';
import type { AppSettings, SettingsStore } from './settings';
import type { SecureSessionStore } from './secureStore';

const HEARTBEAT_MS = 2 * 60 * 1000;
const REPORT_RETRY_MS = 60 * 1000;

export interface ControllerDeps {
  cloud: CloudService | null;
  connectivity: ConnectivityMonitor | null;
  sessionStore: SecureSessionStore | null;
  settings: SettingsStore;
  jobPrinter: JobPrinter;
  listPrinters: () => Promise<PrinterSummary[]>;
  mainWindow: () => BrowserWindow | null;
  onTrayStateChange: () => void;
}

/**
 * Holds the app-wide state that is not the print engine: sign-in, cloud
 * connectivity, the device heartbeat and settings. Pushes changes to the
 * renderer as events.
 */
export class AppController {
  private auth: AuthState = { status: 'signed_out', persistent: false };
  private heartbeat: NodeJS.Timeout | null = null;
  private retry: NodeJS.Timeout | null = null;

  constructor(private readonly deps: ControllerDeps) {}

  async init(): Promise<void> {
    const { cloud, connectivity } = this.deps;
    this.applyLoginItem(this.deps.settings.get());
    if (!cloud || !connectivity) return;
    this.auth = await cloud.authState();
    cloud.onAuthChange(() => void this.refreshAuth());
    connectivity.onChange((status) => this.onConnectivity(status));
    connectivity.start();
    this.retry = setInterval(() => void this.deps.jobPrinter.flush(), REPORT_RETRY_MS);
    this.startHeartbeat();
  }

  dispose(): void {
    this.deps.connectivity?.stop();
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.retry) clearInterval(this.retry);
  }

  get connectivity(): Connectivity {
    return this.deps.connectivity?.current ?? 'not_configured';
  }

  get authState(): AuthState {
    return this.auth;
  }

  state(): AppState {
    return {
      cloud: this.deps.cloud ? 'configured' : 'not_configured',
      auth: this.auth,
      connectivity: this.connectivity,
      settings: this.deps.settings.get(),
      version: app.getVersion(),
      platform: process.platform,
      canLaunchAtStartup: process.platform === 'win32' || process.platform === 'darwin'
    };
  }

  emit(event: AppEvent): void {
    const win = this.deps.mainWindow();
    if (win && !win.isDestroyed()) win.webContents.send('app:event', event);
  }

  async refreshAuth(): Promise<void> {
    if (!this.deps.cloud) return;
    const next = await this.deps.cloud.authState();
    const changed = next.status !== this.auth.status;
    this.auth = next;
    if (changed) {
      this.emit({ type: 'auth', state: next });
      this.deps.onTrayStateChange();
      if (next.status === 'signed_in') void this.afterSignIn();
    }
  }

  setAuth(state: AuthState): void {
    const changed = state.status !== this.auth.status;
    this.auth = state;
    if (changed) {
      this.emit({ type: 'auth', state });
      this.deps.onTrayStateChange();
    }
    if (state.status === 'signed_in') void this.afterSignIn();
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const next = this.deps.settings.update(patch);
    if (patch.launchAtStartup !== undefined) this.applyLoginItem(next);
    this.emit({ type: 'settings', settings: next });
    return next;
  }

  /** After registration: report printers, then send any pending outcomes. */
  async syncPrinters(): Promise<void> {
    if (!this.deps.cloud || this.auth.status !== 'signed_in') return;
    try {
      await this.deps.cloud.syncPrinters(await this.deps.listPrinters());
    } catch {
      // Shown again on the next heartbeat; printing does not depend on it.
    }
  }

  private async afterSignIn(): Promise<void> {
    await this.deps.jobPrinter.flush();
  }

  private onConnectivity(status: Connectivity): void {
    this.emit({ type: 'connectivity', status });
    this.deps.onTrayStateChange();
    if (status === 'online') {
      void this.beat();
      void this.deps.jobPrinter.flush();
    }
  }

  private startHeartbeat(): void {
    this.heartbeat = setInterval(() => void this.beat(), HEARTBEAT_MS);
  }

  private async beat(): Promise<void> {
    const cloud = this.deps.cloud;
    if (!cloud || this.auth.status !== 'signed_in' || this.connectivity !== 'online') return;
    try {
      const active = await cloud.heartbeat();
      if (!active) this.emit({ type: 'device-revoked' });
      else await this.syncPrinters();
    } catch {
      // Network hiccup; the connectivity monitor reports real outages.
    }
  }

  /** Shop context, used by the IPC layer; registers nothing by itself. */
  async shopContext(): Promise<ShopContext> {
    if (!this.deps.cloud) return { hasShop: false };
    return this.deps.cloud.shopContext();
  }

  private applyLoginItem(settings: AppSettings): void {
    if (process.platform !== 'win32' && process.platform !== 'darwin') return;
    if (!app.isPackaged) return; // Never register a development build to start with Windows.
    app.setLoginItemSettings({ openAtLogin: settings.launchAtStartup, args: ['--hidden'] });
  }
}
