import { describe, expect, it } from 'vitest';
import { isMissed, weekRange, weekTile } from './view';
import type { Session } from './model';

describe('weekRange', () => {
  it('names a week of this month by its days, others with the month and, another year, the year', () => {
    expect(weekRange('2026-11-16', '2026-11-17')).toBe('Mon 16 – Sun 22');
    expect(weekRange('2026-11-02', '2026-11-17')).toBe('Mon 2 – Sun 8');
    expect(weekRange('2026-10-26', '2026-11-17')).toBe('Oct 26 – Nov 1');
    expect(weekRange('2026-11-30', '2026-11-17')).toBe('Nov 30 – Dec 6');
    expect(weekRange('2025-12-29', '2026-01-02')).toBe('Dec 29, 2025 – Jan 4');
    expect(weekRange('2026-11-16', '2026-11-17', 'pl')).toBe('pon. 16 – niedz. 22');
  });
});

describe('missed workouts', () => {
  const s = (day: string, status: 'planned' | 'done' | 'skipped', started = false) =>
    ({ id: day, day, status, sport: 'running', title: 'Run', items: [], result: started ? { started_at: '2026-12-10T07:00:00Z' } : null }) as unknown as Session;
  it('a planned day gone by, never started, is missed', () => {
    expect(isMissed(s('2026-12-10', 'planned'), '2026-12-13')).toBe(true);
    expect(isMissed(s('2026-12-13', 'planned'), '2026-12-13')).toBe(false);
    expect(isMissed(s('2026-12-10', 'planned', true), '2026-12-13')).toBe(false);
    expect(isMissed(s('2026-12-10', 'done'), '2026-12-13')).toBe(false);
  });
  it('the tile counts only what is still ahead as to do, and the missed apart', () => {
    const tile = weekTile([s('2026-12-07', 'done'), s('2026-12-10', 'planned'), s('2026-12-12', 'planned'), s('2026-12-13', 'planned')], '2026-12-13');
    expect(tile.kpis?.map((k) => [k.label, k.value])).toEqual([
      ['Done', 1],
      ['Still to do', 1],
      ['Missed', 2]
    ]);
  });
});
