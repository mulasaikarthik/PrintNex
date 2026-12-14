import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRINT_OPTIONS,
  MONTHLY_PRICE_INR,
  TRIAL_DAYS,
  canTransition,
  describeAuthError,
  describeSubscription,
  formatInr,
  isReportableAttemptState,
  jobPrintOptions,
  newPasswordSchema,
  onboardingSchema,
  rupeesToPaise,
  signUpSchema,
  type AttemptState
} from './index';

const NOW = new Date('2026-12-14T10:00:00Z');
const base = { trial_started_at: null, trial_ends_at: null, current_period_end: null, price_paise: 25000 };

describe('describeSubscription', () => {
  it('counts trial days left, rounding up', () => {
    const v = describeSubscription({ ...base, status: 'trialing', trial_started_at: '2026-12-14T09:00:00Z', trial_ends_at: '2026-12-28T09:00:00Z' }, NOW);
    expect(v.state).toBe('trial');
    expect(v.hasService).toBe(true);
    expect(v.daysLeft).toBe(14);
    expect(v.title).toBe('Free trial: 14 days left');
  });
  it('treats a trial past its end as ended, whatever the stored status', () => {
    const v = describeSubscription({ ...base, status: 'trialing', trial_started_at: '2026-11-01T00:00:00Z', trial_ends_at: '2026-11-15T00:00:00Z' }, NOW);
    expect(v).toMatchObject({ state: 'ended', hasService: false, title: 'Free trial ended' });
  });
  it('explains an account that already used its trial', () => {
    const v = describeSubscription({ ...base, status: 'expired' }, NOW);
    expect(v.hasService).toBe(false);
    expect(v.detail).toContain('already used its free trial');
  });
  it('handles active and missing subscriptions', () => {
    expect(describeSubscription({ ...base, status: 'active', current_period_end: '2027-01-10T00:00:00Z' }, NOW).hasService).toBe(true);
    expect(describeSubscription({ ...base, status: 'active', current_period_end: '2026-12-01T00:00:00Z' }, NOW).hasService).toBe(false);
    expect(describeSubscription(null, NOW).hasService).toBe(false);
  });
});

describe('money', () => {
  it('formats paise as rupees', () => {
    expect(formatInr(25000)).toBe('₹250');
    expect(formatInr(250)).toBe('₹2.50');
    expect(formatInr(12345600)).toBe('₹1,23,456');
    expect(rupeesToPaise(2.5)).toBe(250);
  });
});

describe('auth schemas', () => {
  it('requires a reasonable password at sign-up', () => {
    expect(signUpSchema.safeParse({ fullName: 'Ravi', email: 'R@Example.com ', password: 'short1' }).success).toBe(false);
    expect(signUpSchema.safeParse({ fullName: 'Ravi', email: 'ravi@example.com', password: 'onlyletters' }).success).toBe(false);
    const ok = signUpSchema.safeParse({ fullName: 'Ravi', email: ' R@Example.com', password: 'print1234' });
    expect(ok.success && ok.data.email).toBe('r@example.com');
  });
  it('checks the new password confirmation', () => {
    expect(newPasswordSchema.safeParse({ password: 'print1234', confirm: 'print1235' }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ password: 'print1234', confirm: 'print1234' }).success).toBe(true);
  });
  it('turns Supabase errors into operator messages', () => {
    expect(describeAuthError('Invalid login credentials')).toBe('Email or password is incorrect.');
    expect(describeAuthError('Email not confirmed')).toContain('Confirm your email');
    expect(describeAuthError('Token has expired or is invalid')).toContain('expired');
    expect(describeAuthError('boom')).toBe('Something went wrong. Please try again.');
  });
});

describe('onboardingSchema', () => {
  const valid = {
    shop: { name: 'Sai Xerox', phone: '+91 98765 43210', addressLine: 'Near bus stand', city: 'Guntur', state: 'Andhra Pradesh', pincode: '522001' },
    bwPricePaise: 200,
    colorPricePaise: 1000
  };
  it('accepts valid details and rejects bad PIN codes, states and prices', () => {
    expect(onboardingSchema.safeParse(valid).success).toBe(true);
    expect(onboardingSchema.safeParse({ ...valid, shop: { ...valid.shop, pincode: '012345' } }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...valid, shop: { ...valid.shop, state: 'Atlantis' } }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...valid, bwPricePaise: -1 }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...valid, colorPricePaise: 2.5 }).success).toBe(false);
  });
});

describe('jobs', () => {
  const row = { copies: 2, page_range: '1-3', paper_size: 'A4', orientation: 'auto', color_mode: 'grayscale', duplex: 'longEdge', scaling: 'fit' };
  it('maps a job row to print engine options', () => {
    expect(jobPrintOptions(row)).toEqual({ ...DEFAULT_PRINT_OPTIONS, copies: 2, pageRange: '1-3', colorMode: 'grayscale', duplex: 'longEdge' });
  });
  it('refuses rows the engine cannot print', () => {
    expect(jobPrintOptions({ ...row, paper_size: 'A3' })).toBeNull();
    expect(jobPrintOptions({ ...row, copies: 0 })).toBeNull();
  });
  it('reports only settled attempt states', () => {
    expect(isReportableAttemptState('sending')).toBe(false);
    expect(isReportableAttemptState('preparing')).toBe(false);
    expect(isReportableAttemptState('uncertain')).toBe(true);
  });
});

describe('SQL stays in sync with shared rules', () => {
  const sql = fs.readFileSync(path.resolve(__dirname, '../../../supabase/migrations/20261214120200_stage2_functions.sql'), 'utf8');
  it('uses the same trial length and price', () => {
    expect(sql).toContain(`interval '${TRIAL_DAYS} days'`);
    expect(sql).toContain(`'trialing', ${MONTHLY_PRICE_INR * 100}`);
  });
  it('allows exactly the attempt transitions of the print engine', () => {
    const states: AttemptState[] = ['preparing', 'sending', 'spooled', 'failed', 'uncertain', 'confirmed_printed', 'confirmed_not_printed'];
    const body = sql.slice(sql.indexOf('private.attempt_transition_ok'), sql.indexOf('$$;', sql.indexOf('private.attempt_transition_ok')));
    const pairs = new Set([...body.matchAll(/\('(\w+)'(?:::public\.print_attempt_state)?, '(\w+)'(?:::public\.print_attempt_state)?\)/g)].map((m) => `${m[1]}>${m[2]}`));
    for (const from of states) {
      for (const to of states) {
        if (from === to) continue;
        expect(pairs.has(`${from}>${to}`), `${from} -> ${to}`).toBe(canTransition(from, to));
      }
    }
  });
});
