import path from 'node:path';
import { app, BrowserWindow, session, shell } from 'electron';
import { IPC } from '../common/api';
import { AttemptStore } from './attemptStore';
import { TempFileStore } from './fileStore';
import { registerIpc } from './ipc';
import { summarisePrinters } from './printers';
import { PrintEngine } from './printEngine';
import { APP_ORIGIN, registerAppScheme, serveAppProtocol } from './protocol';

// Tests point userData at a throwaway folder so they never touch real history.
if (process.env.PRINTNEX_USER_DATA_DIR) app.setPath('userData', process.env.PRINTNEX_USER_DATA_DIR);

// The dev server URL is honoured only in unpackaged development builds.
const devServerUrl = !app.isPackaged ? process.env.PRINTNEX_DEV_SERVER_URL : undefined;
const distDir = path.join(__dirname, '..');
const rendererDir = path.join(distDir, 'renderer');
const preloadDir = path.join(distDir, 'preload');

function pageUrl(page: 'index.html' | 'print.html'): string {
  return devServerUrl ? new URL(page, devServerUrl).toString() : `${APP_ORIGIN}/${page}`;
}

function isTrustedUrl(url: string): boolean {
  if (url.startsWith(`${APP_ORIGIN}/`)) return true;
  return !!devServerUrl && url.startsWith(devServerUrl);
}

app.enableSandbox();
registerAppScheme();

if (!app.requestSingleInstanceLock()) {
  // A second copy would race the first for printers and the attempt log.
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;
  let files: TempFileStore | null = null;

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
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

  app.whenReady().then(() => {
    serveAppProtocol(rendererDir);
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);

    files = new TempFileStore(app.getPath('temp'));
    files.init();
    const attempts = new AttemptStore(path.join(app.getPath('userData'), 'print-attempts.json'));
    const recovered = attempts.load();
    if (recovered > 0) console.warn(`[printnex] recovered ${recovered} interrupted print attempt(s)`);

    const notifyAttempts = () => mainWindow?.webContents.send(IPC.attemptsChanged);
    const listPrinters = async () => {
      const source = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null;
      if (!source) throw new Error('Main window not available');
      return summarisePrinters(await source.getPrintersAsync());
    };

    const engine = new PrintEngine({
      attempts,
      files,
      listPrinters,
      printPageUrl: () => pageUrl('print.html'),
      preloadDir,
      onAttemptsChanged: notifyAttempts
    });

    registerIpc({
      mainWindow: () => mainWindow,
      isTrustedUrl,
      files,
      attempts,
      engine,
      listPrinters,
      onAttemptsChanged: notifyAttempts
    });

    mainWindow = new BrowserWindow({
      width: 1360,
      height: 880,
      minWidth: 1024,
      minHeight: 680,
      title: 'PrintNex',
      backgroundColor: '#f8fafc',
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
    mainWindow.once('ready-to-show', () => mainWindow?.show());
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
    void mainWindow.loadURL(pageUrl('index.html'));
  });

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    files?.dispose();
    files = null;
  });
}
