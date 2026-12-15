// Types shared by the main process, the preload scripts and the renderers.
// Type-only: nothing here runs in more than one process.
import type {
  AttemptState,
  ColorMode,
  FileKind,
  JobFileRow,
  MarkAttemptRequest,
  OnboardingInput,
  PrintAttempt,
  PrintDocumentRequest,
  PrintJobRow,
  PrintOptions,
  ShopDetails,
  SubscriptionRecord,
  TestPrintRequest
} from '@printnex/shared';
import type { AppSettings } from '../main/settings';

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string };

export interface PrinterSummary {
  /** System printer name, passed to the print API unchanged. */
  name: string;
  displayName: string;
  description: string;
  isDefault: boolean;
  /** Status as reported by the OS, or null when it reports none. */
  status: string | null;
}

export interface ImportedFile {
  fileId: string;
  name: string;
  kind: FileKind;
  sizeBytes: number;
  sha256: string;
}

export type PrintOutcome =
  | { type: 'attempt'; attempt: PrintAttempt }
  | { type: 'busy'; message: string }
  | { type: 'needs_confirmation'; message: string };

// ---- Stage 2: account, shop and cloud ----

export type Connectivity = 'not_configured' | 'checking' | 'online' | 'offline';

export interface AuthUser {
  email: string;
  fullName: string;
}

export type AuthState =
  | { status: 'signed_out'; persistent: boolean }
  | { status: 'signed_in'; user: AuthUser; persistent: boolean };

export interface AppState {
  cloud: 'configured' | 'not_configured';
  auth: AuthState;
  connectivity: Connectivity;
  settings: AppSettings;
  version: string;
  platform: string;
  /** Whether "Launch at Windows startup" can be offered on this OS. */
  canLaunchAtStartup: boolean;
}

export type AppEvent =
  | { type: 'auth'; state: AuthState }
  | { type: 'connectivity'; status: Connectivity }
  | { type: 'settings'; settings: AppSettings }
  | { type: 'device-revoked' }
  | { type: 'navigate'; screen: 'queue' };

export interface ShopInfo {
  id: string;
  name: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  publicCode: string;
  isAcceptingJobs: boolean;
  role: 'owner' | 'staff';
}

export interface PricingRule {
  colorMode: 'grayscale' | 'color';
  twoSided: boolean;
  pricePerPagePaise: number;
}

export type DeviceState =
  | { state: 'registered'; deviceId: string; name: string }
  | { state: 'conflict'; activeName: string; lastSeenAt: string }
  | { state: 'unregistered' };

export type ShopContext =
  | { hasShop: false }
  | {
      hasShop: true;
      shop: ShopInfo;
      subscription: SubscriptionRecord | null;
      pricing: PricingRule[];
      device: DeviceState;
    };

export interface OnboardingResult {
  created: boolean;
  trialStarted: boolean;
  subscriptionStatus: string;
  trialEndsAt: string | null;
}

export interface QueueJob extends PrintJobRow {
  file: Pick<JobFileRow, 'original_name' | 'mime_type' | 'size_bytes' | 'page_count'> | null;
  /** Latest attempt on this PC for the job, if any. */
  local: { attemptId: string; state: AttemptState } | null;
}

export interface OpenedJob {
  job: QueueJob;
  file: ImportedFile;
  /** Print options stored with the request (validated). */
  options: PrintOptions;
}

export interface RevenueDay {
  day: string;
  jobs: number;
  pages: number;
  amountPaise: number;
}

export interface PaymentItem {
  id: string;
  amountPaise: number;
  status: string;
  provider: string;
  paidAt: string | null;
  createdAt: string;
}

export interface ShopQr {
  url: string;
  /** SVG markup of the QR code. */
  svg: string;
}

export interface PrintNexApi {
  app: {
    getState(): Promise<IpcResult<AppState>>;
    onEvent(listener: (event: AppEvent) => void): () => void;
    /** Opens a page of the PrintNex website in the default browser. */
    openWebsite(path: '/signup' | '/forgot-password' | '/account' | '/help' | '/pricing' | '/privacy' | '/terms'): Promise<IpcResult<null>>;
  };
  auth: {
    signIn(input: { email: string; password: string }): Promise<IpcResult<AuthState>>;
    signOut(): Promise<IpcResult<AuthState>>;
    requestPasswordReset(input: { email: string }): Promise<IpcResult<null>>;
  };
  shop: {
    getContext(): Promise<IpcResult<ShopContext>>;
    completeOnboarding(input: OnboardingInput): Promise<IpcResult<OnboardingResult>>;
    registerDevice(input: { replace: boolean }): Promise<IpcResult<DeviceState>>;
    updateDetails(input: ShopDetails): Promise<IpcResult<null>>;
    updatePricing(input: { bwPricePaise: number; colorPricePaise: number }): Promise<IpcResult<null>>;
    setAcceptingJobs(accepting: boolean): Promise<IpcResult<null>>;
    getQr(): Promise<IpcResult<ShopQr>>;
    saveQrPng(): Promise<IpcResult<string | null>>;
  };
  jobs: {
    list(scope: 'active' | 'history'): Promise<IpcResult<QueueJob[]>>;
    approve(jobId: string): Promise<IpcResult<null>>;
    reject(input: { jobId: string; reason: string }): Promise<IpcResult<null>>;
    /** Downloads the job's file into a private temp copy for preview and printing. */
    open(jobId: string): Promise<IpcResult<OpenedJob>>;
    print(input: { jobId: string; fileId: string; printerName: string; confirmReprint?: boolean }): Promise<IpcResult<PrintOutcome>>;
  };
  revenue: {
    summary(days: number): Promise<IpcResult<RevenueDay[]>>;
    payments(): Promise<IpcResult<PaymentItem[]>>;
  };
  settings: {
    update(patch: Partial<AppSettings>): Promise<IpcResult<AppSettings>>;
  };
  printers: {
    list(): Promise<IpcResult<PrinterSummary[]>>;
    /** Records the printer used for customer jobs on the server (when signed in). */
    setShopPrinter(printerName: string): Promise<IpcResult<null>>;
  };
  files: {
    openDialog(): Promise<IpcResult<ImportedFile | null>>;
    importDropped(file: File): Promise<IpcResult<ImportedFile>>;
    read(fileId: string): Promise<IpcResult<Uint8Array>>;
    remove(fileId: string): Promise<IpcResult<null>>;
  };
  print: {
    document(request: PrintDocumentRequest): Promise<IpcResult<PrintOutcome>>;
    test(request: TestPrintRequest): Promise<IpcResult<PrintOutcome>>;
  };
  attempts: {
    list(): Promise<IpcResult<PrintAttempt[]>>;
    mark(request: MarkAttemptRequest): Promise<IpcResult<PrintAttempt>>;
    onChange(listener: () => void): () => void;
  };
}

/** What the hidden print window receives. */
export type PrintJobPayload =
  | { kind: 'document'; fileKind: FileKind; bytes: Uint8Array; options: PrintOptions }
  | {
      kind: 'test';
      options: PrintOptions;
      test: { printerName: string; attemptId: string; createdAt: string; colorMode: ColorMode };
    };

/** Sent by the print window once every page is rendered and decoded. */
export interface PrintReadyReport {
  documentPageCount: number;
  printedPageCount: number;
  orientation: 'portrait' | 'landscape';
}

export interface PrintJobBridge {
  getJob(): Promise<PrintJobPayload>;
  ready(report: PrintReadyReport): void;
  fail(message: string): void;
}

export const IPC = {
  printersList: 'printers:list',
  filesOpenDialog: 'files:open-dialog',
  filesImportPath: 'files:import-path',
  filesRead: 'files:read',
  filesRemove: 'files:remove',
  printDocument: 'print:document',
  printTest: 'print:test',
  attemptsList: 'attempts:list',
  attemptsMark: 'attempts:mark',
  attemptsChanged: 'attempts:changed',
  jobGet: 'print-job:get',
  jobReady: 'print-job:ready',
  jobFail: 'print-job:fail',
  appState: 'app:state',
  appEvent: 'app:event',
  appOpenWebsite: 'app:open-website',
  authSignIn: 'auth:sign-in',
  authSignOut: 'auth:sign-out',
  authReset: 'auth:reset',
  shopContext: 'shop:context',
  shopOnboard: 'shop:onboard',
  shopRegisterDevice: 'shop:register-device',
  shopUpdate: 'shop:update',
  shopPricing: 'shop:pricing',
  shopAccepting: 'shop:accepting',
  shopQr: 'shop:qr',
  shopQrSave: 'shop:qr-save',
  jobsList: 'jobs:list',
  jobsApprove: 'jobs:approve',
  jobsReject: 'jobs:reject',
  jobsOpen: 'jobs:open',
  jobsPrint: 'jobs:print',
  revenueSummary: 'revenue:summary',
  revenuePayments: 'revenue:payments',
  settingsUpdate: 'settings:update',
  printersSetShop: 'printers:set-shop'
} as const;
