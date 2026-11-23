import { describe, expect, it } from 'vitest';
import { after, asWork, DEFAULT_PREFS, mmss, readPrefs } from './timer';

describe('the workout timer', () => {
  it('reads its settings, falling back to the defaults', () => {
    expect(readPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(readPrefs('not json')).toEqual(DEFAULT_PREFS);
    expect(readPrefs('{"work":45,"rest":120,"autoRest":false,"restOnTick":false}')).toEqual({ work: 45, rest: 120, autoRest: false, restOnTick: false });
    expect(readPrefs('{"work":2,"rest":"x"}')).toEqual(DEFAULT_PREFS);
  });
  it('keeps the rest length saved before 1.7', () => {
    expect(readPrefs(null, '150').rest).toBe(150);
    expect(readPrefs('{"rest":60}', '150').rest).toBe(60);
  });
  it('rests right after work only when asked to', () => {
    expect(after('work', { autoRest: true })).toBe('rest');
    expect(after('work', { autoRest: false })).toBe(null);
    expect(after('rest', { autoRest: true })).toBe(null);
  });
  it('takes a set time as whole seconds', () => {
    expect(asWork(44.6)).toBe(45);
    expect(asWork(0)).toBeUndefined();
    expect(asWork(undefined)).toBeUndefined();
  });
  it('shows minutes and seconds', () => {
    expect(mmss(90)).toBe('1:30');
    expect(mmss(5)).toBe('0:05');
  });
});
