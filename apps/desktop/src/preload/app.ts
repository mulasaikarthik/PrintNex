// Preload for the main window. Exposes a small, fixed API; the renderer never
// gets ipcRenderer, Node or Electron objects.
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { IPC, type PrintNexApi } from '../common/api';

const api: PrintNexApi = {
  printers: {
    list: () => ipcRenderer.invoke(IPC.printersList)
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
