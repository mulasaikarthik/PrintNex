import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  describeAuthError,
  detectFileKind,
  FILE_KIND_MIME,
  MAX_FILE_BYTES,
  type JobFileRow,
  type OnboardingInput,
  type PrintAttempt,
  type PrintJobRow,
  type ShopDetails,
  type SubscriptionRecord
} from '@printnex/shared';
import type {
  AuthState,
  DeviceState,
  OnboardingResult,
  PaymentItem,
  PricingRule,
  QueueJob,
  RevenueDay,
  ShopContext,
  ShopInfo
} from '../common/api';
import type { CloudConfig } from './config';
import { UserError } from './errors';
import type { SecureSessionStore } from './secureStore';

export interface DeviceIdentity {
  installationId: string;
  name: string;
  platform: 'win32' | 'darwin' | 'linux';
  appVersion: string;
}

export interface DeviceRecordStore {
  getDeviceId(): string | null;
  setDeviceId(id: string | null): void;
}

const OFFLINE_MESSAGE = 'Cannot reach PrintNex. Check the internet connection and try again.';
const JOB_COLUMNS =
  'id, shop_id, job_number, status, customer_name, customer_phone, customer_note, copies, page_range, paper_size, orientation, color_mode, duplex, scaling, page_count, amount_paise, approved_at, completed_at, rejected_reason, last_error, created_at, updated_at';

interface PostgrestLikeError {
  code?: string;
  message?: string;
}

/**
 * Turns Supabase errors into messages an operator can act on. The database
 * functions raise readable messages for the expected cases (no access, wrong
 * state, trial ended); anything else becomes a generic message.
 */
export function toUserError(error: unknown, fallback = 'PrintNex could not complete this. Try again.'): UserError {
  if (error instanceof UserError) return error;
  const e = error as PostgrestLikeError & { name?: string };
  const message = e?.message ?? '';
  if (/fetch failed|network|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ERR_INTERNET|ERR_NAME_NOT_RESOLVED|Failed to fetch/i.test(message)) {
    return new UserError(OFFLINE_MESSAGE);
  }
  if (e?.code === 'PGRST301' || e?.code === '28000' || /JWT expired|not authenticated/i.test(message)) {
    return new UserError('Your session has ended. Sign in again.');
  }
  // Messages from RAISE in our SQL functions (access, state, trial, validation).
  if (e?.code && ['42501', 'P0002', '55000', '22023'].includes(e.code) && message) return new UserError(message);
  if (e?.code === '23514' || e?.code === '23502') return new UserError('Some details are not valid. Check the form and try again.');
  return new UserError(fallback);
}

/**
 * Everything the desktop app does with Supabase, from the main process only.
 * Uses the public anon key plus the signed-in owner's session; row level
 * security and the SQL functions decide what is allowed. Tokens never reach
 * the renderer.
 */
export class CloudService {
  readonly client: SupabaseClient;
  private shopIdCache: string | null = null;

  constructor(
    private readonly config: CloudConfig,
    private readonly sessionStore: SecureSessionStore,
    private readonly device: DeviceIdentity,
    private readonly deviceStore: DeviceRecordStore,
    fetchImpl: typeof fetch
  ) {
    this.client = createClient(config.supabaseUrl, config.anonKey, {
      auth: {
        storage: sessionStore,
        storageKey: 'printnex.auth',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        // Password reset emails use token_hash links handled by the website.
        flowType: 'implicit'
      },
      global: { fetch: fetchImpl }
    });
  }

  get webUrl(): string {
    return this.config.webUrl;
  }

  // ---------------------------------------------------------------- auth

  async authState(): Promise<AuthState> {
    const persistent = this.sessionStore.persistent;
    const { data } = await this.client.auth.getSession();
    const user = data.session?.user;
    if (!user) return { status: 'signed_out', persistent };
    return {
      status: 'signed_in',
      persistent,
      user: { email: user.email ?? '', fullName: String(user.user_metadata?.full_name ?? '') }
    };
  }

  onAuthChange(listener: () => void): void {
    this.client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') this.shopIdCache = null;
      // Defer: Supabase holds a lock while running listeners.
      setTimeout(listener, 0);
    });
  }

  async signIn(email: string, password: string): Promise<AuthState> {
    let result;
    try {
      result = await this.client.auth.signInWithPassword({ email, password });
    } catch (error) {
      throw toUserError(error);
    }
    if (result.error) throw new UserError(describeAuthError(result.error.message));
    return this.authState();
  }

  async signOut(): Promise<AuthState> {
    try {
      await this.client.auth.signOut({ scope: 'local' });
    } catch {
      // Offline: the local session is still removed below.
    }
    this.sessionStore.clear();
    this.shopIdCache = null;
    return { status: 'signed_out', persistent: this.sessionStore.persistent };
  }

  async requestPasswordReset(email: string): Promise<void> {
    let result;
    try {
      result = await this.client.auth.resetPasswordForEmail(email, {
        redirectTo: `${this.config.webUrl}/auth/confirm?next=/reset-password`
      });
    } catch (error) {
      throw toUserError(error);
    }
    // Do not reveal whether the email has an account; only report real failures.
    if (result.error && /rate limit|too many/i.test(result.error.message)) {
      throw new UserError(describeAuthError(result.error.message));
    }
  }

  private async userId(): Promise<string> {
    const { data } = await this.client.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new UserError('Sign in first.');
    return id;
  }

  // ---------------------------------------------------------------- shop

  private async requireShopId(): Promise<string> {
    if (this.shopIdCache) return this.shopIdCache;
    const ctx = await this.shopContext();
    if (!ctx.hasShop) throw new UserError('Finish shop setup first.');
    return ctx.shop.id;
  }

  async shopContext(): Promise<ShopContext> {
    const userId = await this.userId();
    const { data: member, error } = await this.client
      .from('shop_members')
      .select('role, shops (id, name, phone, address_line, city, state, pincode, public_code, is_accepting_jobs)')
      .eq('user_id', userId)
      .order('created_at')
      .limit(1)
      .maybeSingle();
    if (error) throw toUserError(error, 'Could not load your shop.');
    const s = member?.shops as unknown as Record<string, unknown> | null;
    if (!member || !s) {
      this.shopIdCache = null;
      return { hasShop: false };
    }
    const shop: ShopInfo = {
      id: String(s.id),
      name: String(s.name),
      phone: String(s.phone),
      addressLine: String(s.address_line ?? ''),
      city: String(s.city),
      state: String(s.state),
      pincode: String(s.pincode),
      publicCode: String(s.public_code),
      isAcceptingJobs: Boolean(s.is_accepting_jobs),
      role: member.role === 'owner' ? 'owner' : 'staff'
    };
    this.shopIdCache = shop.id;

    const [subRes, pricingRes] = await Promise.all([
      this.client
        .from('subscriptions')
        .select('status, trial_started_at, trial_ends_at, current_period_end, price_paise')
        .eq('shop_id', shop.id)
        .maybeSingle(),
      this.client.from('pricing_rules').select('color_mode, two_sided, price_per_page_paise').eq('shop_id', shop.id).eq('paper_size', 'A4')
    ]);
    if (subRes.error) throw toUserError(subRes.error, 'Could not load your subscription.');
    if (pricingRes.error) throw toUserError(pricingRes.error, 'Could not load your prices.');
    const pricing: PricingRule[] = (pricingRes.data ?? []).map((r) => ({
      colorMode: r.color_mode === 'color' ? 'color' : 'grayscale',
      twoSided: Boolean(r.two_sided),
      pricePerPagePaise: Number(r.price_per_page_paise)
    }));
    return {
      hasShop: true,
      shop,
      subscription: (subRes.data as SubscriptionRecord | null) ?? null,
      pricing,
      device: await this.deviceState(shop.id)
    };
  }

  /** What the server knows about this PC. Does not register it. */
  private async deviceState(shopId: string): Promise<DeviceState> {
    const id = this.deviceStore.getDeviceId();
    if (!id) return { state: 'unregistered' };
    const { data, error } = await this.client.from('devices').select('id, name, status').eq('id', id).eq('shop_id', shopId).maybeSingle();
    if (error) throw toUserError(error, 'Could not check this PC.');
    if (!data || data.status !== 'active') {
      this.deviceStore.setDeviceId(null);
      return { state: 'unregistered' };
    }
    return { state: 'registered', deviceId: String(data.id), name: String(data.name) };
  }

  async completeOnboarding(input: OnboardingInput): Promise<OnboardingResult> {
    const { data, error } = await this.client.rpc('complete_shop_onboarding', {
      p_name: input.shop.name,
      p_phone: input.shop.phone,
      p_address_line: input.shop.addressLine,
      p_city: input.shop.city,
      p_state: input.shop.state,
      p_pincode: input.shop.pincode,
      p_bw_price_paise: input.bwPricePaise,
      p_color_price_paise: input.colorPricePaise
    });
    if (error) throw toUserError(error, 'Shop setup failed. Nothing was saved. Try again.');
    const r = data as { shop_id: string; created: boolean; trial_started: boolean; subscription_status: string; trial_ends_at: string | null };
    this.shopIdCache = r.shop_id;
    return { created: r.created, trialStarted: r.trial_started, subscriptionStatus: r.subscription_status, trialEndsAt: r.trial_ends_at };
  }

  async registerDevice(replace: boolean): Promise<DeviceState> {
    const { data, error } = await this.client.rpc('register_device', {
      p_installation_id: this.device.installationId,
      p_name: this.device.name,
      p_platform: this.device.platform,
      p_app_version: this.device.appVersion,
      p_replace_active: replace
    });
    if (error) throw toUserError(error, 'Could not register this PC.');
    const r = data as { result: string; device_id?: string; active_device?: { name: string; last_seen_at: string } };
    if (r.result === 'conflict' && r.active_device) {
      return { state: 'conflict', activeName: r.active_device.name, lastSeenAt: r.active_device.last_seen_at };
    }
    if (!r.device_id) throw new UserError('Could not register this PC.');
    this.deviceStore.setDeviceId(r.device_id);
    return { state: 'registered', deviceId: r.device_id, name: this.device.name };
  }

  /** Returns false if this PC was removed from the shop (e.g. replaced by another PC). */
  async heartbeat(): Promise<boolean> {
    const id = this.deviceStore.getDeviceId();
    if (!id) return true;
    const { data, error } = await this.client.rpc('device_heartbeat', { p_device_id: id, p_app_version: this.device.appVersion });
    if (error) {
      if (error.code === 'P0002') {
        this.deviceStore.setDeviceId(null);
        return false;
      }
      throw toUserError(error);
    }
    if (data === 'revoked') {
      this.deviceStore.setDeviceId(null);
      return false;
    }
    return true;
  }

  async updateShopDetails(details: ShopDetails): Promise<void> {
    const shopId = await this.requireShopId();
    const { error } = await this.client
      .from('shops')
      .update({
        name: details.name,
        phone: details.phone,
        address_line: details.addressLine,
        city: details.city,
        state: details.state,
        pincode: details.pincode
      })
      .eq('id', shopId);
    if (error) throw toUserError(error, 'Could not save shop details.');
  }

  async setAcceptingJobs(accepting: boolean): Promise<void> {
    const shopId = await this.requireShopId();
    const { error } = await this.client.from('shops').update({ is_accepting_jobs: accepting }).eq('id', shopId);
    if (error) throw toUserError(error, 'Could not change this setting.');
  }

  async updatePricing(bwPricePaise: number, colorPricePaise: number): Promise<void> {
    const shopId = await this.requireShopId();
    for (const [mode, price] of [
      ['grayscale', bwPricePaise],
      ['color', colorPricePaise]
    ] as const) {
      const { error } = await this.client.from('pricing_rules').update({ price_per_page_paise: price }).eq('shop_id', shopId).eq('color_mode', mode);
      if (error) throw toUserError(error, 'Could not save prices.');
    }
  }

  // ---------------------------------------------------------------- printers

  async syncPrinters(printers: { name: string; displayName: string; isDefault: boolean; status: string | null }[]): Promise<void> {
    const id = this.deviceStore.getDeviceId();
    if (!id) return;
    const { error } = await this.client.rpc('sync_printers', {
      p_device_id: id,
      p_printers: printers.slice(0, 100).map((p) => ({
        system_name: p.name,
        display_name: p.displayName || p.name,
        is_os_default: p.isDefault,
        status_text: p.status
      }))
    });
    if (error) throw toUserError(error, 'Could not update the printer list online.');
  }

  async setShopPrinter(systemName: string): Promise<void> {
    const id = this.deviceStore.getDeviceId();
    if (!id) return;
    const { data, error } = await this.client.from('printers').select('id').eq('device_id', id).eq('system_name', systemName).maybeSingle();
    if (error) throw toUserError(error);
    if (!data) return; // Not synced yet; the next sync records it.
    const res = await this.client.rpc('select_shop_printer', { p_printer_id: data.id });
    if (res.error) throw toUserError(res.error, 'Could not save the printer choice online.');
  }

  // ---------------------------------------------------------------- jobs

  async listJobs(scope: 'active' | 'history'): Promise<Omit<QueueJob, 'local'>[]> {
    const shopId = await this.requireShopId();
    const statuses = scope === 'active' ? ['pending_approval', 'approved', 'spooled', 'needs_check'] : ['completed', 'rejected', 'cancelled'];
    const { data, error } = await this.client
      .from('print_jobs')
      .select(`${JOB_COLUMNS}, job_files (original_name, mime_type, size_bytes, page_count)`)
      .eq('shop_id', shopId)
      .in('status', statuses)
      .order('created_at', { ascending: scope === 'active' })
      .limit(scope === 'active' ? 200 : 100);
    if (error) throw toUserError(error, 'Could not load print requests.');
    return (data ?? []).map((row) => {
      const { job_files, ...job } = row as PrintJobRow & { job_files: QueueJob['file'][] | QueueJob['file'] };
      const file = Array.isArray(job_files) ? (job_files[0] ?? null) : (job_files ?? null);
      return { ...(job as PrintJobRow), file };
    });
  }

  async getJob(jobId: string): Promise<{ job: PrintJobRow; file: JobFileRow | null }> {
    const shopId = await this.requireShopId();
    const { data, error } = await this.client
      .from('print_jobs')
      .select(`${JOB_COLUMNS}, job_files (id, job_id, storage_path, original_name, mime_type, size_bytes, sha256, page_count)`)
      .eq('id', jobId)
      .eq('shop_id', shopId)
      .maybeSingle();
    if (error) throw toUserError(error, 'Could not load this print request.');
    if (!data) throw new UserError('This print request no longer exists.');
    const { job_files, ...job } = data as PrintJobRow & { job_files: JobFileRow[] | JobFileRow | null };
    const file = Array.isArray(job_files) ? (job_files[0] ?? null) : job_files;
    return { job: job as PrintJobRow, file };
  }

  async approveJob(jobId: string): Promise<void> {
    const { error } = await this.client.rpc('approve_print_job', { p_job_id: jobId });
    if (error) throw toUserError(error, 'Could not approve this request.');
  }

  async rejectJob(jobId: string, reason: string): Promise<void> {
    const { error } = await this.client.rpc('reject_print_job', { p_job_id: jobId, p_reason: reason });
    if (error) throw toUserError(error, 'Could not reject this request.');
  }

  /**
   * Downloads a job's file from private storage and checks it is exactly the
   * file that was uploaded (size, SHA-256, content type) before it can be
   * previewed or printed.
   */
  async downloadJobFile(file: JobFileRow): Promise<Uint8Array> {
    if (file.size_bytes > MAX_FILE_BYTES) throw new UserError('This file is too large to print.');
    const { data, error } = await this.client.storage.from('job-files').download(file.storage_path);
    if (error || !data) throw toUserError(error, 'Could not download the file. Try again.');
    const bytes = new Uint8Array(await data.arrayBuffer());
    if (bytes.length !== file.size_bytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) {
      throw new UserError('The downloaded file does not match the uploaded file. It was not opened.');
    }
    const kind = detectFileKind(bytes);
    if (!kind || FILE_KIND_MIME[kind] !== file.mime_type) {
      throw new UserError('This file is not a valid PDF, JPG or PNG. It was not opened.');
    }
    return bytes;
  }

  async reportAttempt(jobId: string, attempt: PrintAttempt): Promise<void> {
    const deviceId = this.deviceStore.getDeviceId();
    if (!deviceId) throw new UserError('This PC is not registered.');
    const { error } = await this.client.rpc('record_print_attempt', {
      p_device_id: deviceId,
      p_job_id: jobId,
      p_local_attempt_id: attempt.id,
      p_state: attempt.state,
      p_printer_name: attempt.printerName,
      p_page_count: attempt.pageCount,
      p_copies: attempt.options.copies,
      p_detail: attempt.detail.slice(0, 1000)
    });
    if (error) throw toUserError(error, 'Could not report the print result.');
  }

  // ---------------------------------------------------------------- revenue

  async revenue(days: number): Promise<RevenueDay[]> {
    const shopId = await this.requireShopId();
    const { data, error } = await this.client.rpc('get_revenue_summary', { p_shop_id: shopId, p_days: days });
    if (error) throw toUserError(error, 'Could not load revenue.');
    return ((data ?? []) as { day: string; jobs: number; pages: number; amount_paise: number }[]).map((r) => ({
      day: r.day,
      jobs: Number(r.jobs),
      pages: Number(r.pages),
      amountPaise: Number(r.amount_paise)
    }));
  }

  async payments(): Promise<PaymentItem[]> {
    const shopId = await this.requireShopId();
    const { data, error } = await this.client
      .from('payments')
      .select('id, amount_paise, status, provider, paid_at, created_at')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw toUserError(error, 'Could not load payments.');
    return (data ?? []).map((p) => ({
      id: String(p.id),
      amountPaise: Number(p.amount_paise),
      status: String(p.status),
      provider: String(p.provider),
      paidAt: (p.paid_at as string | null) ?? null,
      createdAt: String(p.created_at)
    }));
  }
}
