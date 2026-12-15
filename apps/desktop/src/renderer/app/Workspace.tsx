import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import {
  BarChart3,
  CreditCard,
  FileText,
  History as HistoryIcon,
  Inbox,
  LayoutDashboard,
  LogOut,
  Printer,
  QrCode,
  Settings as SettingsIcon,
  Wifi,
  WifiOff
} from 'lucide-react';
import { describeSubscription } from '@printnex/shared';
import type { AppState, Connectivity } from '../../common/api';
import { api, getSelectedPrinter, useLoad } from '../lib/api';
import { LogoMark } from './Logo';
import { DocumentPreview } from './screens/DocumentPreview';
import { HistoryScreen } from './screens/HistoryScreen';
import { Overview } from './screens/Overview';
import { Printers } from './screens/Printers';
import { Queue } from './screens/Queue';
import { Revenue } from './screens/Revenue';
import { Settings } from './screens/Settings';
import { ShopQrScreen } from './screens/ShopQr';
import { Subscription } from './screens/Subscription';
import type { ShopReady } from './SignedIn';

export type Screen = 'overview' | 'queue' | 'preview' | 'printers' | 'qr' | 'history' | 'revenue' | 'subscription' | 'settings';

const NAV: { id: Screen; label: string; icon: typeof Inbox; ownerOnly?: boolean }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'queue', label: 'Print Queue', icon: Inbox },
  { id: 'preview', label: 'Document Preview', icon: FileText },
  { id: 'printers', label: 'Printers', icon: Printer },
  { id: 'qr', label: 'Shop QR', icon: QrCode },
  { id: 'history', label: 'Print History', icon: HistoryIcon },
  { id: 'revenue', label: 'Revenue', icon: BarChart3, ownerOnly: true },
  { id: 'subscription', label: 'Subscription', icon: CreditCard },
  { id: 'settings', label: 'Settings', icon: SettingsIcon }
];

interface WorkspaceValue {
  state: AppState;
  setState: Dispatch<SetStateAction<AppState | null>>;
  ctx: ShopReady;
  reloadShop: () => Promise<void>;
  go: (screen: Screen) => void;
  online: boolean;
  signOut: () => void;
}
const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function useWorkspace(): WorkspaceValue {
  const v = useContext(WorkspaceContext);
  if (!v) throw new Error('useWorkspace outside Workspace');
  return v;
}

export function Workspace(props: {
  state: AppState;
  setState: Dispatch<SetStateAction<AppState | null>>;
  ctx: ShopReady;
  reloadShop: () => Promise<void>;
  onSignOut: () => void;
}) {
  const { state, ctx } = props;
  const [screen, setScreen] = useState<Screen>('overview');
  const online = state.connectivity === 'online';
  const sub = describeSubscription(ctx.subscription);
  const pending = useLoad(() => api.jobs.list('active'), [online], 30_000);
  const waiting = pending.data?.filter((j) => j.status === 'pending_approval' || j.status === 'needs_check').length ?? 0;

  useEffect(
    () =>
      api.app.onEvent((e) => {
        if (e.type === 'navigate') setScreen(e.screen);
      }),
    []
  );

  // Record the printer chosen on this PC as the shop's printer (best effort).
  useEffect(() => {
    const name = getSelectedPrinter();
    if (name && online) void api.printers.setShopPrinter(name);
  }, [online]);

  const value: WorkspaceValue = { ...props, go: setScreen, online, signOut: props.onSignOut };
  const nav = NAV.filter((n) => !n.ownerOnly || ctx.shop.role === 'owner');

  return (
    <WorkspaceContext.Provider value={value}>
      <div className="grid h-full grid-cols-[208px_1fr] grid-rows-[48px_1fr]">
        <div className="col-span-2 flex items-center justify-between border-b border-line bg-surface pl-4 pr-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <LogoMark className="size-6" />
            <span className="truncate text-[13px] font-semibold" data-testid="shop-name">
              {ctx.shop.name}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setScreen('subscription')}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${sub.hasService ? 'bg-success-soft text-success' : 'bg-warn-soft text-amber-700 dark:text-amber-300'}`}
            >
              {sub.title}
            </button>
            <ConnectivityPill status={state.connectivity} />
            <span className="hidden max-w-48 truncate text-xs text-muted lg:inline">{state.auth.status === 'signed_in' ? state.auth.user.email : ''}</span>
            <button type="button" onClick={props.onSignOut} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-ink" title="Sign out" aria-label="Sign out">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>

        <nav className="flex flex-col gap-0.5 border-r border-line bg-surface p-2" aria-label="Workspace">
          {nav.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setScreen(id)}
              aria-current={screen === id ? 'page' : undefined}
              data-testid={`nav-${id}`}
              className={`flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left text-[13px] transition-colors ${
                screen === id ? 'bg-brand-soft font-semibold text-brand' : 'text-muted hover:bg-surface-2 hover:text-ink'
              }`}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="flex-1">{label}</span>
              {id === 'queue' && waiting > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] font-semibold text-white">{waiting}</span>}
            </button>
          ))}
          <div className="mt-auto px-2.5 pb-1 pt-3 text-[11px] text-faint">PrintNex {state.version}</div>
        </nav>

        <main className="min-h-0 min-w-0 overflow-hidden">
          {!online && screen !== 'preview' && screen !== 'history' && screen !== 'settings' && (
            <div className="border-b border-amber-300/60 bg-warn-soft px-5 py-1.5 text-xs text-amber-800 dark:text-amber-200">
              Offline. Customer requests pause until the connection returns. Local printing in Document Preview still works.
            </div>
          )}
          <div key={screen} className="pn-in h-full">
            {screen === 'overview' && <Overview />}
            {screen === 'queue' && <Queue />}
            {screen === 'preview' && <DocumentPreview />}
            {screen === 'printers' && <Printers />}
            {screen === 'qr' && <ShopQrScreen />}
            {screen === 'history' && <HistoryScreen />}
            {screen === 'revenue' && <Revenue />}
            {screen === 'subscription' && <Subscription />}
            {screen === 'settings' && <Settings />}
          </div>
        </main>
      </div>
    </WorkspaceContext.Provider>
  );
}

export function ConnectivityPill({ status }: { status: Connectivity }) {
  const map = {
    online: { label: 'Online', cls: 'text-success', Icon: Wifi },
    offline: { label: 'Offline', cls: 'text-amber-600 dark:text-amber-400', Icon: WifiOff },
    checking: { label: 'Connecting…', cls: 'text-muted', Icon: Wifi },
    not_configured: { label: 'Local only', cls: 'text-muted', Icon: WifiOff }
  }[status];
  return (
    <span className={`flex items-center gap-1.5 text-xs font-medium ${map.cls}`} data-testid="connectivity" title={`PrintNex cloud: ${map.label}`}>
      <map.Icon className="size-3.5" aria-hidden />
      {map.label}
    </span>
  );
}

/** Scrollable screen body with standard padding. */
export function ScreenBody({ children }: { children: ReactNode }) {
  return <div className="h-full overflow-y-auto p-5">{children}</div>;
}
