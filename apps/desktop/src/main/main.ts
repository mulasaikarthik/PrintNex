import path from 'node:path';
import { app, BrowserWindow, Menu, nativeImage, net, safeStorage, session, shell, Tray } from 'electron';
import { IPC } from '../common/api';
import { AppController } from './appController';
import { AttemptStore } from './attemptStore';
import { CloudService } from './cloud';
import { loadCloudConfig } from './config';
import { ConnectivityMonitor } from './connectivity';
import { DeviceFileStore, deviceIdentity } from './deviceIdentity';
import { TempFileStore } from './fileStore';
import { registerIpc } from './ipc';
import { JobLinkStore } from './jobLinks';
import { JobPrinter } from './jobPrinter';
import { summarisePrinters } from './printers';
import { PrintEngine } from './printEngine';
import { APP_ORIGIN, registerAppScheme, serveAppProtocol } from './protocol';
import { SecureSessionStore, type OsCrypto } from './secureStore';
import { SettingsStore } from './settings';

// Tests point userData at a throwaway folder so they never touch real history.
if (process.env.PRINTNEX_USER_DATA_DIR) app.setPath('userData', process.env.PRINTNEX_USER_DATA_DIR);

// The dev server URL is honoured only in unpackaged development builds.
const devServerUrl = !app.isPackaged ? process.env.PRINTNEX_DEV_SERVER_URL : undefined;
const distDir = path.join(__dirname, '..');
const rendererDir = path.join(distDir, 'renderer');
const preloadDir = path.join(distDir, 'preload');
const resourcesDir = path.join(app.getAppPath(), 'resources');
/** Started by Windows at sign-in: stay in the tray until the operator opens the window. */
const startHidden = process.argv.includes('--hidden');

function pageUrl(page: 'index.html' | 'print.html'): string {
  return devServerUrl ? new URL(page, devServerUrl).toString() : `${APP_ORIGIN}/${page}`;
}

function isTrustedUrl(url: string): boolean {
  if (url.startsWith(`${APP_ORIGIN}/`)) return true;
  return !!devServerUrl && url.startsWith(devServerUrl);
}

/**
 * Electron safeStorage uses DPAPI on Windows and the Keychain on macOS. On
 * Linux it can fall back to a hard-coded key ("basic_text"), which is not real
 * protection, so sessions are then kept in memory only.
 */
const osCrypto: OsCrypto = {
  isAvailable: () => {
    if (!safeStorage.isEncryptionAvailable()) return false;
    if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') return false;
    return true;
  },
  encrypt: (plain) => safeStorage.encryptString(plain),
  decrypt: (data) => safeStorage.decryptString(data)
};

app.enableSandbox();
registerAppScheme();

if (!app.requestSingleInstanceLock()) {
  // A second copy would race the first for printers and the attempt log.
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;
  let files: TempFileStore | null = null;
  let tray: Tray | null = null;
  let controller: AppController | null = null;
  let quitting = false;

  const showWindow = () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  };

  app.on('second-instance', showWindow);
  app.on('before-quit', () => {
    quitting = true;
  });

  // Lock down every web contents the app creates, including print windows.
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (!isTrustedUrl(url)) event.preventDefault();
    });
    contents.on('will-redirect', (event, url) => {
      if (!isTrustedUrl(url)) event.preventDefault();
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });

  app.whenReady().then(async () => {
    serveAppProtocol(rendererDir);
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);

    const userData = app.getPath('userData');
    files = new TempFileStore(app.getPath('temp'));
    files.init();
    const attempts = new AttemptStore(path.join(userData, 'print-attempts.json'));
    const recovered = attempts.load();
    if (recovered > 0) console.warn(`[printnex] recovered ${recovered} interrupted print attempt(s)`);

    const listPrinters = async () => {
      const source = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null;
      if (!source) throw new Error('Main window not available');
      return summarisePrinters(await source.getPrintersAsync());
    };

    // ---- cloud (Stage 2) ----
    const settings = new SettingsStore(path.join(userData, 'settings.json'));
    const config = loadCloudConfig(app.isPackaged);
    const deviceStore = new DeviceFileStore(path.join(userData, 'device.json'));
    const sessionStore = config ? new SecureSessionStore(path.join(userData, 'session.bin'), osCrypto) : null;
    // net.fetch uses Chromium's network stack: Windows proxy settings and certificate store.
    const fetchImpl = ((input: RequestInfo | URL, init?: RequestInit) =>
      net.fetch(input instanceof URL ? input.toString() : input, init)) as typeof fetch;
    const cloud =
      config && sessionStore ? new CloudService(config, sessionStore, deviceIdentity(deviceStore, app.getVersion()), deviceStore, fetchImpl) : null;
    const connectivity = config ? new ConnectivityMonitor(`${config.supabaseUrl}/auth/v1/health`, config.anonKey, fetchImpl) : null;

    let jobPrinter: JobPrinter | null = null;
    const notifyAttempts = () => {
      mainWindow?.webContents.send(IPC.attemptsChanged);
      jobPrinter?.onAttemptsChanged();
    };

    const engine = new PrintEngine({
      attempts,
      files,
      listPrinters,
      printPageUrl: () => pageUrl('print.html'),
      preloadDir,
      onAttemptsChanged: notifyAttempts
    });
    jobPrinter = new JobPrinter(() => (controller?.authState.status === 'signed_in' ? cloud : null), files, attempts, engine, new JobLinkStore(path.join(userData, 'job-links.json')));

    controller = new AppController({
      cloud,
      connectivity,
      sessionStore,
      settings,
      jobPrinter,
      listPrinters,
      mainWindow: () => mainWindow,
      onTrayStateChange: () => updateTray()
    });

    registerIpc({
      mainWindow: () => mainWindow,
      isTrustedUrl,
      files,
      attempts,
      engine,
      listPrinters,
      onAttemptsChanged: notifyAttempts,
      controller,
      cloud,
      jobPrinter
    });

    mainWindow = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 1024,
      minHeight: 640,
      title: 'PrintNex',
      icon: path.join(resourcesDir, 'icon.png'),
      backgroundColor: '#f4f6fa',
      show: false,
      webPreferences: {
        preload: path.join(preloadDir, 'app.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: false
      }
    });
    mainWindow.removeMenu();
    mainWindow.once('ready-to-show', () => {
      if (!startHidden) mainWindow?.show();
    });
    // Closing the window keeps PrintNex in the tray (if enabled) so requests keep arriving.
    mainWindow.on('close', (event) => {
      if (!quitting && tray && settings.get().closeToTray) {
        event.preventDefault();
        mainWindow?.hide();
      }
    });
    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    createTray();
    await controller.init();
    void mainWindow.loadURL(pageUrl('index.html'));
  });

  function createTray(): void {
    try {
      tray = new Tray(nativeImage.createFromPath(path.join(resourcesDir, 'tray.png')));
    } catch {
      tray = null; // Some Linux desktops have no tray; the window then closes normally.
      return;
    }
    tray.on('click', showWindow);
    tray.on('double-click', showWindow);
    updateTray();
  }

  function updateTray(): void {
    if (!tray || tray.isDestroyed()) return;
    const connectivity = controller?.connectivity ?? 'not_configured';
    const signedIn = controller?.authState.status === 'signed_in';
    const statusLabel =
      connectivity === 'not_configured'
        ? 'Local printing only'
        : !signedIn
          ? 'Signed out'
          : connectivity === 'online'
            ? 'Online'
            : connectivity === 'offline'
              ? 'Offline: requests paused'
              : 'Connecting…';
    const online = connectivity === 'online' && signedIn;
    tray.setImage(nativeImage.createFromPath(path.join(resourcesDir, online ? 'tray.png' : 'tray-offline.png')));
    tray.setToolTip(`PrintNex: ${statusLabel}`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `PrintNex: ${statusLabel}`, enabled: false },
        { type: 'separator' },
        { label: 'Open PrintNex', click: showWindow },
        {
          label: 'Print Queue',
          enabled: signedIn,
          click: () => {
            showWindow();
            controller?.emit({ type: 'navigate', screen: 'queue' });
          }
        },
        { type: 'separator' },
        {
          label: 'Quit PrintNex',
          click: () => {
            quitting = true;
            app.quit();
          }
        }
      ])
    );
  }

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    controller?.dispose();
    tray?.destroy();
    files?.dispose();
    files = null;
  });
}
