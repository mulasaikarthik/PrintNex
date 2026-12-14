import type { PrintJobBridge, PrintNexApi } from '../common/api';

declare global {
  interface Window {
    printnex: PrintNexApi;
    printJob: PrintJobBridge;
  }
}
export {};
