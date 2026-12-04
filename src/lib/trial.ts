// PipReader's 7-day trial. The start time is kept on this device only.
// No payment: after the trial, Pro features show the Unlock Pro sheet.
import { isProFeature } from './pro-config.ts';

export const TRIAL_DAYS = 7;
export const TRIAL_KEY = 'pipreader.trialStart';
const DAY = 24 * 60 * 60 * 1000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function deviceStore(): Store | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

export function trialStart(store: Store | null = deviceStore(), now = Date.now()): number {
  if (!store) return now;
  try {
    const saved = Number(store.getItem(TRIAL_KEY));
    if (Number.isFinite(saved) && saved > 0) return saved;
    store.setItem(TRIAL_KEY, String(now));
  } catch { /* storage blocked: the trial lasts this visit */ }
  return now;
}

export function trialActive(store: Store | null = deviceStore(), now = Date.now()): boolean {
  return now - trialStart(store, now) < TRIAL_DAYS * DAY;
}

export function trialDaysLeft(store: Store | null = deviceStore(), now = Date.now()): number {
  return Math.max(0, Math.ceil((trialStart(store, now) + TRIAL_DAYS * DAY - now) / DAY));
}

export function canUse(feature: string, store: Store | null = deviceStore(), now = Date.now()): boolean {
  return !isProFeature(feature) || trialActive(store, now);
}
