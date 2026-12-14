// Preload for the hidden print window. It can only fetch its own job and
// report whether rendering finished.
import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type PrintJobBridge } from '../common/api';

const bridge: PrintJobBridge = {
  getJob: () => ipcRenderer.invoke(IPC.jobGet),
  ready: (report) => ipcRenderer.send(IPC.jobReady, report),
  fail: (message) => ipcRenderer.send(IPC.jobFail, String(message).slice(0, 500))
};

contextBridge.exposeInMainWorld('printJob', bridge);
