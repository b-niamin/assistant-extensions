/**
 * The workout timer's rules, kept pure for tests: two phases (work, then rest), its settings and the step
 * that follows a phase. The component (`ui/RestTimer.svelte`) keeps the clock.
 */
export type Phase = 'work' | 'rest';

export interface TimerPrefs {
  /** The work length, seconds: a timed set's time, loaded when its field is focused. */
  work: number;
  /** The rest length, seconds, used when an exercise has none of its own. */
  rest: number;
  /** Rest starts by itself the moment the work countdown ends. */
  autoRest: boolean;
  /** Ticking a set starts the rest. */
  restOnTick: boolean;
}

export const PREFS_KEY = 'training.timer';
/** Before 1.7 only the rest length was kept, under this key. */
export const OLD_KEY = 'training.rest';
export const DEFAULT_PREFS: TimerPrefs = { work: 30, rest: 90, autoRest: true, restOnTick: true };
export const MIN_S = 5;
export const MAX_S = 3600;

export const clampS = (s: number): number => Math.min(MAX_S, Math.max(MIN_S, Math.round(s)));

/** The saved settings, whatever storage held (nothing, the old rest length, a broken value). */
export function readPrefs(raw: string | null | undefined, old?: string | null): TimerPrefs {
  const p: TimerPrefs = { ...DEFAULT_PREFS };
  let o: Partial<Record<keyof TimerPrefs, unknown>> = {};
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (v && typeof v === 'object') o = v;
  } catch {
    /* broken: the defaults */
  }
  const sec = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= MIN_S ? clampS(v) : undefined);
  p.work = sec(o.work) ?? p.work;
  p.rest = sec(o.rest) ?? sec(parseInt(old ?? '', 10)) ?? p.rest;
  if (typeof o.autoRest === 'boolean') p.autoRest = o.autoRest;
  if (typeof o.restOnTick === 'boolean') p.restOnTick = o.restOnTick;
  return p;
}

/** What follows a finished (or skipped) phase: rest after work when the setting says so, else nothing. */
export const after = (phase: Phase, prefs: Pick<TimerPrefs, 'autoRest'>): Phase | null => (phase === 'work' && prefs.autoRest ? 'rest' : null);

/** A set's time as the timer takes it: whole seconds, or nothing under the minimum. */
export const asWork = (seconds: number | undefined | null): number | undefined =>
  seconds != null && Number.isFinite(seconds) && seconds >= 1 ? Math.min(MAX_S, Math.round(seconds)) : undefined;

export const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
