// Preload for the main window. Exposes a small, fixed API; the renderer never
// gets ipcRenderer, Node or Electron objects, and never sees auth tokens.
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { IPC, type AppEvent, type PrintNexApi } from '../common/api';

const api: PrintNexApi = {
  app: {
    getState: () => ipcRenderer.invoke(IPC.appState),
    onEvent: (listener) => {
      const wrapped = (_e: unknown, event: AppEvent) => listener(event);
      ipcRenderer.on(IPC.appEvent, wrapped);
      return () => ipcRenderer.removeListener(IPC.appEvent, wrapped);
    },
    openWebsite: (path) => ipcRenderer.invoke(IPC.appOpenWebsite, path)
  },
  auth: {
    signIn: (input) => ipcRenderer.invoke(IPC.authSignIn, input),
    signOut: () => ipcRenderer.invoke(IPC.authSignOut),
    requestPasswordReset: (input) => ipcRenderer.invoke(IPC.authReset, input)
  },
  shop: {
    getContext: () => ipcRenderer.invoke(IPC.shopContext),
    completeOnboarding: (input) => ipcRenderer.invoke(IPC.shopOnboard, input),
    registerDevice: (input) => ipcRenderer.invoke(IPC.shopRegisterDevice, input),
    updateDetails: (input) => ipcRenderer.invoke(IPC.shopUpdate, input),
    updatePricing: (input) => ipcRenderer.invoke(IPC.shopPricing, input),
    setAcceptingJobs: (accepting) => ipcRenderer.invoke(IPC.shopAccepting, accepting),
    getQr: () => ipcRenderer.invoke(IPC.shopQr),
    saveQrPng: () => ipcRenderer.invoke(IPC.shopQrSave)
  },
  jobs: {
    list: (scope) => ipcRenderer.invoke(IPC.jobsList, scope),
    approve: (jobId) => ipcRenderer.invoke(IPC.jobsApprove, jobId),
    reject: (input) => ipcRenderer.invoke(IPC.jobsReject, input),
    open: (jobId) => ipcRenderer.invoke(IPC.jobsOpen, jobId),
    print: (input) => ipcRenderer.invoke(IPC.jobsPrint, input)
  },
  revenue: {
    summary: (days) => ipcRenderer.invoke(IPC.revenueSummary, days),
    payments: () => ipcRenderer.invoke(IPC.revenuePayments)
  },
  settings: {
    update: (patch) => ipcRenderer.invoke(IPC.settingsUpdate, patch)
  },
  printers: {
    list: () => ipcRenderer.invoke(IPC.printersList),
    setShopPrinter: (name) => ipcRenderer.invoke(IPC.printersSetShop, name)
  },
  files: {
    openDialog: () => ipcRenderer.invoke(IPC.filesOpenDialog),
    importDropped: (file: File) => {
      const filePath = webUtils.getPathForFile(file);
      if (!filePath) return Promise.resolve({ ok: false, error: 'This item is not a local file.' });
      return ipcRenderer.invoke(IPC.filesImportPath, filePath);
    },
    read: (fileId) => ipcRenderer.invoke(IPC.filesRead, fileId),
    remove: (fileId) => ipcRenderer.invoke(IPC.filesRemove, fileId)
  },
  print: {
    document: (request) => ipcRenderer.invoke(IPC.printDocument, request),
    test: (request) => ipcRenderer.invoke(IPC.printTest, request)
  },
  attempts: {
    list: () => ipcRenderer.invoke(IPC.attemptsList),
    mark: (request) => ipcRenderer.invoke(IPC.attemptsMark, request),
    onChange: (listener) => {
      const wrapped = () => listener();
      ipcRenderer.on(IPC.attemptsChanged, wrapped);
      return () => ipcRenderer.removeListener(IPC.attemptsChanged, wrapped);
    }
  }
};

contextBridge.exposeInMainWorld('printnex', api);
