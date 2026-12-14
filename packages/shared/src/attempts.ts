import type { PrintOptions } from './printOptions';

/**
 * Lifecycle of one print attempt.
 *
 * preparing   Pages are being rendered. Nothing has been sent to the printer.
 * sending     Electron's print() was called; waiting for the spooler result.
 * spooled     Windows accepted the job into the print queue. This is NOT proof
 *             that paper came out of the printer.
 * failed      Definitely not sent to the printer (bad file, missing printer,
 *             render error, or the app closed while still preparing).
 * uncertain   print() was called but the outcome is unknown (error result,
 *             timeout, or the app closed while sending). Pages may or may not
 *             have printed. Never retried automatically.
 * confirmed_printed / confirmed_not_printed
 *             The operator checked the printer and recorded the real outcome.
 */
export type AttemptState =
  | 'preparing'
  | 'sending'
  | 'spooled'
  | 'failed'
  | 'uncertain'
  | 'confirmed_printed'
  | 'confirmed_not_printed';

export type AttemptKind = 'document' | 'test';

export interface AttemptHistoryEntry {
  state: AttemptState;
  at: string;
  note?: string;
}

export interface PrintAttempt {
  id: string;
  kind: AttemptKind;
  createdAt: string;
  updatedAt: string;
  printerName: string;
  /** Display name of the source file, or "Test page". */
  fileName: string;
  /** SHA-256 of the file content; for test pages "test:<printer>". */
  contentKey: string;
  options: PrintOptions;
  /** Pages selected for printing (per copy). */
  pageCount: number;
  state: AttemptState;
  /** Human-readable explanation of the latest state. */
  detail: string;
  history: AttemptHistoryEntry[];
}

const TRANSITIONS: Record<AttemptState, readonly AttemptState[]> = {
  preparing: ['sending', 'failed'],
  sending: ['spooled', 'uncertain'],
  spooled: ['confirmed_printed', 'confirmed_not_printed'],
  uncertain: ['confirmed_printed', 'confirmed_not_printed'],
  failed: [],
  confirmed_printed: [],
  confirmed_not_printed: []
};

export function canTransition(from: AttemptState, to: AttemptState): boolean {
  return TRANSITIONS[from].includes(to);
}

export const ACTIVE_STATES: readonly AttemptState[] = ['preparing', 'sending'];

export function isActive(state: AttemptState): boolean {
  return ACTIVE_STATES.includes(state);
}

/** States in which the operator may record the physical outcome. */
export function needsOperatorCheck(state: AttemptState): boolean {
  return state === 'spooled' || state === 'uncertain';
}

/**
 * What an attempt left behind by an app crash or forced close becomes on the
 * next start. Preparing jobs never reached the printer, so they failed.
 * Sending jobs may have reached it, so they are uncertain.
 */
export function recoverInterruptedState(state: AttemptState): AttemptState | null {
  if (state === 'preparing') return 'failed';
  if (state === 'sending') return 'uncertain';
  return null;
}

export type PrintGate =
  | { allowed: true }
  | { allowed: false; reason: 'busy'; message: string }
  | { allowed: false; reason: 'needs_confirmation'; message: string; previous: PrintAttempt };

/**
 * Decides whether a new attempt may start.
 *
 * - Only one job may be active at a time (stops double clicks and overlap).
 * - If the same content was already sent to a printer, or its outcome is
 *   uncertain, the operator must explicitly confirm a reprint. Test pages are
 *   exempt from the reprint check.
 */
export function evaluatePrintGate(
  attempts: readonly PrintAttempt[],
  request: { kind: AttemptKind; contentKey: string; confirmReprint?: boolean }
): PrintGate {
  const active = attempts.find((a) => isActive(a.state));
  if (active) {
    return {
      allowed: false,
      reason: 'busy',
      message: `"${active.fileName}" is still being sent to ${active.printerName}. Wait for it to finish.`
    };
  }
  if (request.kind === 'test' || request.confirmReprint) return { allowed: true };

  const previous = [...attempts]
    .filter((a) => a.contentKey === request.contentKey)
    .filter((a) => a.state === 'spooled' || a.state === 'uncertain' || a.state === 'confirmed_printed')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!previous) return { allowed: true };

  const when = previous.createdAt;
  const message =
    previous.state === 'uncertain'
      ? `An earlier attempt to print this file (${when}) has an unknown outcome. Check ${previous.printerName} before printing again, or pages may print twice.`
      : `This file was already sent to ${previous.printerName} (${when}). Printing again will produce another copy.`;
  return { allowed: false, reason: 'needs_confirmation', message, previous };
}

export const ATTEMPT_STATE_LABEL: Record<AttemptState, string> = {
  preparing: 'Preparing pages',
  sending: 'Sending to printer',
  spooled: 'Sent to Windows print queue',
  failed: 'Failed, not sent',
  uncertain: 'Outcome unknown',
  confirmed_printed: 'Printed (confirmed)',
  confirmed_not_printed: 'Not printed (confirmed)'
};
