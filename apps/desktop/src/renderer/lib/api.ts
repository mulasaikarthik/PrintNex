import { useCallback, useEffect, useRef, useState } from 'react';
import type { IpcResult } from '../../common/api';

export const api = window.printnex;

export function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

export interface Loadable<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => Promise<void>;
}

/** Loads data through the preload API and optionally refreshes it on a timer. */
export function useLoad<T>(load: () => Promise<IpcResult<T>>, deps: unknown[], refreshMs?: number): Loadable<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const alive = useRef(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const value = unwrap(await loadRef.current());
      if (!alive.current) return;
      setData(value);
      setError(null);
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void reload();
    const timer = refreshMs ? setInterval(() => void reload(), refreshMs) : null;
    return () => {
      alive.current = false;
      if (timer) clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload };
}

/** The printer chosen on this PC (same key the Stage 1 print screen uses). */
export const PRINTER_KEY = 'printnex.selectedPrinter';
const PRINTER_EVENT = 'printnex:printer-changed';

export function getSelectedPrinter(): string {
  return localStorage.getItem(PRINTER_KEY) ?? '';
}

export function setSelectedPrinter(name: string): void {
  if (name) localStorage.setItem(PRINTER_KEY, name);
  else localStorage.removeItem(PRINTER_KEY);
  window.dispatchEvent(new Event(PRINTER_EVENT));
}

export function useSelectedPrinter(): [string, (name: string) => void] {
  const [name, setName] = useState(getSelectedPrinter);
  useEffect(() => {
    const sync = () => setName(getSelectedPrinter());
    window.addEventListener(PRINTER_EVENT, sync);
    return () => window.removeEventListener(PRINTER_EVENT, sync);
  }, []);
  return [name, setSelectedPrinter];
}

export function timeAgo(iso: string): string {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
