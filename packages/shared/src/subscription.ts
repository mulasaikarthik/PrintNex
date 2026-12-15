import { MONTHLY_PRICE_INR, TRIAL_DAYS } from './constants';

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'expired' | 'cancelled';

export interface SubscriptionRecord {
  status: SubscriptionStatus;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  price_paise: number;
}

export interface SubscriptionView {
  /** What the shop owner should understand right now. */
  state: 'trial' | 'active' | 'ended' | 'payment_due';
  /** Can the shop approve customer print requests? (Same rule as private.shop_has_service in SQL.) */
  hasService: boolean;
  /** Whole days left in the trial or paid period, rounded up; null when not applicable. */
  daysLeft: number | null;
  endsAt: string | null;
  title: string;
  detail: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function describeSubscription(sub: SubscriptionRecord | null, now: Date = new Date()): SubscriptionView {
  if (!sub) {
    return { state: 'ended', hasService: false, daysLeft: null, endsAt: null, title: 'No subscription', detail: 'Finish shop setup to start your free trial.' };
  }
  const left = (iso: string | null) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - now.getTime()) / DAY_MS)) : null);
  if (sub.status === 'trialing' && sub.trial_ends_at && Date.parse(sub.trial_ends_at) > now.getTime()) {
    const days = left(sub.trial_ends_at);
    return {
      state: 'trial',
      hasService: true,
      daysLeft: days,
      endsAt: sub.trial_ends_at,
      title: `Free trial: ${days} day${days === 1 ? '' : 's'} left`,
      detail: `Your ${TRIAL_DAYS}-day trial ends on ${formatDate(sub.trial_ends_at)}. After that PrintNex costs ₹${MONTHLY_PRICE_INR}/month.`
    };
  }
  if (sub.status === 'active' && (!sub.current_period_end || Date.parse(sub.current_period_end) > now.getTime())) {
    return {
      state: 'active',
      hasService: true,
      daysLeft: left(sub.current_period_end),
      endsAt: sub.current_period_end,
      title: 'Subscription active',
      detail: sub.current_period_end ? `Paid until ${formatDate(sub.current_period_end)}.` : 'Your subscription is active.'
    };
  }
  if (sub.status === 'past_due') {
    return { state: 'payment_due', hasService: false, daysLeft: 0, endsAt: sub.current_period_end, title: 'Payment due', detail: 'Renew to keep approving customer print requests.' };
  }
  const trialEnded = sub.status === 'trialing' || (sub.status === 'expired' && sub.trial_started_at);
  return {
    state: 'ended',
    hasService: false,
    daysLeft: 0,
    endsAt: sub.trial_ends_at ?? sub.current_period_end,
    title: trialEnded ? 'Free trial ended' : 'Subscription inactive',
    detail:
      sub.status === 'expired' && !sub.trial_started_at
        ? 'This account has already used its free trial.'
        : 'Renew to keep approving customer print requests. Local printing still works.'
  };
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
