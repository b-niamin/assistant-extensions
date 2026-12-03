/**
 * The Garmin user profile, pure: what Garmin answers (health.garmin_profile, raw JSON) as the page and the
 * tools show it, and the check of a change before it is queued (services/garmin-sync/sync/garmin_profile.py
 * checks the same again and sends it). Weight is a weigh-in on Garmin (op add_weight), the rest one
 * update_profile write.
 */

export const HR_METHODS = ['HR_MAX', 'HR_RESERVE', 'LACTATE_THRESHOLD'] as const;
export type HrMethod = (typeof HR_METHODS)[number];
export const GENDERS = ['MALE', 'FEMALE'] as const;
export const HR_FLOORS = 5;
export const POWER_FLOORS = 7;

export interface HrZones {
  sport: string;
  method: HrMethod | null;
  max_hr: number | null;
  resting_hr: number | null;
  lactate_threshold_hr: number | null;
  /** Lower bound of zone 1..5, bpm. */
  floors: (number | null)[];
}

export interface PowerZones {
  sport: string;
  ftp: number | null;
  /** Lower bound of zone 1..7, W. */
  floors: (number | null)[];
}

export interface GarminProfile {
  fetched_at: string | null;
  /** Parts Garmin did not answer on the last read, and why. */
  errors: Record<string, string>;
  weight_kg: number | null;
  height_cm: number | null;
  birth_date: string | null;
  gender: string | null;
  lactate_threshold_hr: number | null;
  /** Threshold pace from Garmin's lactate threshold speed, read only. */
  threshold_pace_s_per_km: number | null;
  vo2max_running: number | null;
  vo2max_cycling: number | null;
  /** HH:MM */
  sleep_time: string | null;
  wake_time: string | null;
  measurement_system: string | null;
  hr_zones: HrZones[];
  power_zones: PowerZones[];
}

export interface ProfileRow {
  settings: unknown;
  hr_zones: unknown;
  power_zones: unknown;
  errors: unknown;
  fetched_at: unknown;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Seconds after midnight as HH:MM. */
export function hhmm(seconds: unknown): string | null {
  const s = num(seconds);
  if (s === null || s < 0) return null;
  const m = Math.round(s / 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Garmin's lactateThresholdSpeed as seconds per km. ASSUMPTION: Garmin keeps it in tens of metres per
 * second (0.33 = 3.3 m/s); a value already in m/s (above 2) is taken as it is.
 */
export function thresholdPace(speed: unknown): number | null {
  const v = num(speed);
  if (!v || v <= 0) return null;
  const mps = v < 2 ? v * 10 : v;
  return Math.round(1000 / mps);
}

const sportOf = (z: Obj) => String(z.sport ?? 'DEFAULT').toUpperCase();
const SPORT_ORDER = ['DEFAULT', 'RUNNING', 'CYCLING', 'SWIMMING'];
const bySport = (a: { sport: string }, b: { sport: string }) => {
  const i = (s: string) => (SPORT_ORDER.includes(s) ? SPORT_ORDER.indexOf(s) : SPORT_ORDER.length);
  return i(a.sport) - i(b.sport) || a.sport.localeCompare(b.sport);
};

export function profileOf(row: ProfileRow | null | undefined): GarminProfile | null {
  if (!row) return null;
  const settings = obj(row.settings);
  const user = obj(settings.userData);
  const sleep = obj(settings.userSleep);
  const grams = num(user.weight);
  const hr = (Array.isArray(row.hr_zones) ? row.hr_zones : []).map(obj).filter((z) => z.changeState !== 'DELETED');
  const power = (Array.isArray(row.power_zones) ? row.power_zones : []).map(obj);
  const method = str(hr[0]?.trainingMethod);
  return {
    fetched_at: row.fetched_at instanceof Date ? row.fetched_at.toISOString() : str(row.fetched_at),
    errors: Object.fromEntries(Object.entries(obj(row.errors)).map(([k, v]) => [k, String(v)])),
    weight_kg: grams ? r1(grams > 1000 ? grams / 1000 : grams) : null,
    height_cm: num(user.height),
    birth_date: str(user.birthDate),
    gender: str(user.gender),
    lactate_threshold_hr: num(user.lactateThresholdHeartRate),
    threshold_pace_s_per_km: thresholdPace(user.lactateThresholdSpeed),
    vo2max_running: num(user.vo2MaxRunning),
    vo2max_cycling: num(user.vo2MaxCycling),
    sleep_time: hhmm(sleep.sleepTime),
    wake_time: hhmm(sleep.wakeTime),
    measurement_system: str(user.measurementSystem),
    hr_zones: hr
      .map((z) => ({
        sport: sportOf(z),
        method: (HR_METHODS as readonly string[]).includes(String(z.trainingMethod)) ? (z.trainingMethod as HrMethod) : method && (HR_METHODS as readonly string[]).includes(method) ? (method as HrMethod) : null,
        max_hr: num(z.maxHeartRateUsed),
        resting_hr: num(z.restingHeartRateUsed),
        lactate_threshold_hr: num(z.lactateThresholdHeartRateUsed),
        floors: Array.from({ length: HR_FLOORS }, (_, i) => num(z[`zone${i + 1}Floor`]))
      }))
      .sort(bySport),
    power_zones: power
      .map((z) => ({ sport: sportOf(z), ftp: num(z.functionalThresholdPower), floors: Array.from({ length: POWER_FLOORS }, (_, i) => num(z[`zone${i + 1}Floor`])) }))
      .filter((z) => z.ftp !== null || z.floors.some((f) => f !== null))
      .sort(bySport)
  };
}

/** Age in whole years on `today` (YYYY-MM-DD). */
export function ageOn(birth: string | null, today: string): number | null {
  if (!birth || !/^\d{4}-\d{2}-\d{2}/.test(birth)) return null;
  const [by, bm, bd] = birth.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** Zone floors Garmin would start from: % of max, % of the reserve above resting, or % of the LTHR. */
export function suggestedHrFloors(z: Pick<HrZones, 'method' | 'max_hr' | 'resting_hr' | 'lactate_threshold_hr'>): number[] | null {
  const pct = [0.5, 0.6, 0.7, 0.8, 0.9];
  if (z.method === 'HR_RESERVE' && z.max_hr && z.resting_hr) return pct.map((p) => Math.round(z.resting_hr! + (z.max_hr! - z.resting_hr!) * p));
  if (z.method === 'LACTATE_THRESHOLD' && z.lactate_threshold_hr) return [0.65, 0.8, 0.89, 0.95, 1].map((p) => Math.round(z.lactate_threshold_hr! * p));
  if (z.max_hr) return pct.map((p) => Math.round(z.max_hr! * p));
  return null;
}

/** Coggan's seven power zones from FTP: 0, 55, 75, 90, 105, 120, 150 %. */
export function suggestedPowerFloors(ftp: number | null): number[] | null {
  return ftp ? [0, 0.55, 0.75, 0.9, 1.05, 1.2, 1.5].map((p) => Math.round(ftp * p)) : null;
}

// -- a change -----------------------------------------------------------------------------------------
export interface SettingsChange {
  height_cm?: number;
  birth_date?: string;
  gender?: string;
  lactate_threshold_hr?: number;
  sleep_time?: string;
  wake_time?: string;
}
export interface HrChange {
  sport: string;
  method?: string;
  max_hr?: number;
  resting_hr?: number;
  lactate_threshold_hr?: number;
  floors?: number[];
}
export interface PowerChange {
  sport: string;
  ftp?: number;
  floors?: number[];
}
export interface ProfileChange {
  weight_kg?: number;
  settings?: SettingsChange;
  hr_zones?: HrChange[];
  power_zones?: PowerChange[];
}

const HHMM = /^([01]?\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const inRange = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

function floorsProblem(f: unknown, n: number, lo: number, hi: number, what: string): string | null {
  if (!Array.isArray(f) || f.length !== n) return `${what} needs ${n} zone floors`;
  if (f.some((v) => !inRange(v, lo, hi))) return `${what} floors must be ${lo}-${hi}`;
  if (f.some((v, i) => i > 0 && v <= f[i - 1])) return `${what} floors must go up from zone to zone`;
  return null;
}

/** What is wrong with a change (English, for the tool and the page), empty when it can be queued. */
export function changeProblems(c: ProfileChange): string[] {
  const out: string[] = [];
  const s = c.settings ?? {};
  if (c.weight_kg === undefined && !Object.keys(s).length && !c.hr_zones?.length && !c.power_zones?.length) return ['Nothing to change.'];
  if (c.weight_kg !== undefined && !inRange(c.weight_kg, 20, 400)) out.push('weight_kg must be 20-400');
  if (s.height_cm !== undefined && !inRange(s.height_cm, 50, 260)) out.push('height_cm must be 50-260');
  if (s.birth_date !== undefined && (!DAY.test(s.birth_date) || s.birth_date < '1900-01-01' || Number.isNaN(Date.parse(s.birth_date)))) out.push('birth_date must be YYYY-MM-DD');
  if (s.gender !== undefined && !(GENDERS as readonly string[]).includes(s.gender)) out.push('gender must be MALE or FEMALE');
  if (s.lactate_threshold_hr !== undefined && !inRange(s.lactate_threshold_hr, 80, 230)) out.push('lactate_threshold_hr must be 80-230');
  for (const k of ['sleep_time', 'wake_time'] as const) if (s[k] !== undefined && !HHMM.test(s[k]!)) out.push(`${k} must be HH:MM`);
  for (const z of c.hr_zones ?? []) {
    if (z.method !== undefined && !(HR_METHODS as readonly string[]).includes(z.method)) out.push(`method must be ${HR_METHODS.join(', ')}`);
    if (z.max_hr !== undefined && !inRange(z.max_hr, 100, 240)) out.push('max_hr must be 100-240');
    if (z.resting_hr !== undefined && !inRange(z.resting_hr, 25, 120)) out.push('resting_hr must be 25-120');
    if (z.lactate_threshold_hr !== undefined && !inRange(z.lactate_threshold_hr, 80, 230)) out.push('lactate_threshold_hr must be 80-230');
    if (z.floors !== undefined) {
      const p = floorsProblem(z.floors, HR_FLOORS, 30, 240, 'heart rate');
      if (p) out.push(p);
      else if (z.max_hr !== undefined && z.floors[HR_FLOORS - 1] >= z.max_hr) out.push('zone 5 must start below the max heart rate');
    }
  }
  for (const z of c.power_zones ?? []) {
    if (z.ftp !== undefined && !inRange(z.ftp, 30, 800)) out.push('ftp must be 30-800 W');
    if (z.floors !== undefined) {
      const p = floorsProblem(z.floors, POWER_FLOORS, 0, 3000, 'power');
      if (p) out.push(p);
    }
  }
  return out;
}

/** Only the fields that differ from what Garmin has now (a form posts every field). */
export function settingsDiff(now: GarminProfile | null, next: SettingsChange): SettingsChange {
  const out: SettingsChange = {};
  for (const [k, v] of Object.entries(next) as [keyof SettingsChange, string | number | undefined][]) {
    if (v === undefined || v === '') continue;
    if (now && String(now[k] ?? '') === String(v)) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** The writes a change becomes: a weigh-in, and one update_profile with the rest. */
export function writesOf(c: ProfileChange, at = new Date()): { op: 'add_weight' | 'update_profile'; payload: Record<string, unknown> }[] {
  const out: { op: 'add_weight' | 'update_profile'; payload: Record<string, unknown> }[] = [];
  if (c.weight_kg !== undefined) out.push({ op: 'add_weight', payload: { kg: c.weight_kg, at: at.toISOString(), from: 'profile' } });
  const rest = {
    ...(c.settings && Object.keys(c.settings).length ? { settings: c.settings } : {}),
    ...(c.hr_zones?.length ? { hr_zones: c.hr_zones } : {}),
    ...(c.power_zones?.length ? { power_zones: c.power_zones } : {})
  };
  if (Object.keys(rest).length) out.push({ op: 'update_profile', payload: rest });
  return out;
}

/** A number from a form field, or undefined when it is empty. */
export function formNumber(v: FormDataEntryValue | null): number | undefined {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
