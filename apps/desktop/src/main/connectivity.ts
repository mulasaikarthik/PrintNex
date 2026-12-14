import type { Connectivity } from '../common/api';

const CHECK_EVERY_MS = 20_000;
const TIMEOUT_MS = 6_000;

/**
 * Tells the operator whether PrintNex cloud is reachable, by asking Supabase
 * Auth's health endpoint. Local printing never depends on this.
 */
export class ConnectivityMonitor {
  private status: Connectivity = 'checking';
  private timer: NodeJS.Timeout | null = null;
  private readonly listeners = new Set<(status: Connectivity) => void>();

  constructor(
    private readonly healthUrl: string,
    private readonly anonKey: string,
    private readonly fetchImpl: typeof fetch
  ) {}

  get current(): Connectivity {
    return this.status;
  }

  onChange(listener: (status: Connectivity) => void): void {
    this.listeners.add(listener);
  }

  start(): void {
    if (this.timer) return;
    void this.check();
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async check(): Promise<Connectivity> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let next: Connectivity;
    try {
      const res = await this.fetchImpl(this.healthUrl, { headers: { apikey: this.anonKey }, signal: controller.signal });
      next = res.ok ? 'online' : 'offline';
    } catch {
      next = 'offline';
    } finally {
      clearTimeout(timeout);
    }
    if (next !== this.status) {
      this.status = next;
      for (const l of this.listeners) l(next);
    }
    return next;
  }
}
