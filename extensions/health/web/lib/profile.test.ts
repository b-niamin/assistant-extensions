import { describe, expect, it } from 'vitest';
import { ageOn, changeProblems, hhmm, profileOf, settingsDiff, suggestedHrFloors, suggestedPowerFloors, thresholdPace, writesOf } from './profile';

const ROW = {
  settings: {
    id: 1,
    userData: { gender: 'MALE', weight: 76400, height: 180, birthDate: '1985-04-02', lactateThresholdHeartRate: 168, lactateThresholdSpeed: 0.33, vo2MaxRunning: 54, measurementSystem: 'metric' },
    userSleep: { sleepTime: 81000, wakeTime: 25200 }
  },
  hr_zones: [
    { sport: 'RUNNING', trainingMethod: 'LACTATE_THRESHOLD', lactateThresholdHeartRateUsed: 168, maxHeartRateUsed: 190, zone1Floor: 109, zone2Floor: 134, zone3Floor: 150, zone4Floor: 160, zone5Floor: 168 },
    { sport: 'DEFAULT', trainingMethod: 'HR_MAX', maxHeartRateUsed: 190, restingHeartRateUsed: 48, zone1Floor: 95, zone2Floor: 114, zone3Floor: 133, zone4Floor: 152, zone5Floor: 171 },
    { sport: 'CYCLING', changeState: 'DELETED' }
  ],
  power_zones: [{ sport: 'CYCLING', functionalThresholdPower: 250, zone1Floor: 0, zone2Floor: 138 }, { sport: 'RUNNING' }],
  errors: {},
  fetched_at: new Date('2026-12-03T19:00:00Z')
};

describe('the Garmin profile', () => {
  it('reads what Garmin answers into plain units', () => {
    const p = profileOf(ROW)!;
    expect(p).toMatchObject({ weight_kg: 76.4, height_cm: 180, gender: 'MALE', lactate_threshold_hr: 168, sleep_time: '22:30', wake_time: '07:00', vo2max_running: 54 });
    expect(p.threshold_pace_s_per_km).toBe(303);
    expect(p.hr_zones.map((z) => z.sport)).toEqual(['DEFAULT', 'RUNNING']);
    expect(p.hr_zones[1].floors).toEqual([109, 134, 150, 160, 168]);
    expect(p.power_zones).toEqual([{ sport: 'CYCLING', ftp: 250, floors: [0, 138, null, null, null, null, null] }]);
    expect(p.fetched_at).toBe('2026-12-03T19:00:00.000Z');
    expect(profileOf(null)).toBeNull();
    expect(profileOf({ settings: null, hr_zones: null, power_zones: null, errors: { settings: 'HTTPError' }, fetched_at: null })!.errors).toEqual({ settings: 'HTTPError' });
  });

  it('small helpers', () => {
    expect(hhmm(0)).toBe('00:00');
    expect(hhmm(null)).toBeNull();
    expect(thresholdPace(3.3)).toBe(303);
    expect(ageOn('1985-04-02', '2026-04-01')).toBe(40);
    expect(ageOn('1985-04-02', '2026-04-02')).toBe(41);
    expect(suggestedHrFloors({ method: 'HR_RESERVE', max_hr: 190, resting_hr: 50, lactate_threshold_hr: null })).toEqual([120, 134, 148, 162, 176]);
    expect(suggestedHrFloors({ method: 'HR_MAX', max_hr: null, resting_hr: null, lactate_threshold_hr: null })).toBeNull();
    expect(suggestedPowerFloors(200)).toEqual([0, 110, 150, 180, 210, 240, 300]);
  });

  it('checks a change before it is queued', () => {
    expect(changeProblems({})).toEqual(['Nothing to change.']);
    expect(changeProblems({ weight_kg: 75.2, settings: { sleep_time: '23:00' } })).toEqual([]);
    expect(changeProblems({ settings: { gender: 'other', wake_time: '7' } })).toEqual(['gender must be MALE or FEMALE', 'wake_time must be HH:MM']);
    expect(changeProblems({ hr_zones: [{ sport: 'DEFAULT', max_hr: 170, floors: [100, 120, 140, 150, 170] }] })).toEqual(['zone 5 must start below the max heart rate']);
    expect(changeProblems({ power_zones: [{ sport: 'CYCLING', floors: [0, 100, 90, 1, 2, 3, 4] }] })).toEqual(['power floors must go up from zone to zone']);
  });

  it('sends only what changed, the weight as a weigh-in', () => {
    const now = profileOf(ROW)!;
    expect(settingsDiff(now, { height_cm: 180, birth_date: '1985-04-02', sleep_time: '23:00', gender: 'MALE' })).toEqual({ sleep_time: '23:00' });
    const at = new Date('2026-12-03T20:00:00Z');
    expect(writesOf({ weight_kg: 75, settings: {} }, at)).toEqual([{ op: 'add_weight', payload: { kg: 75, at: '2026-12-03T20:00:00.000Z', from: 'profile' } }]);
    expect(writesOf({ power_zones: [{ sport: 'CYCLING', ftp: 260 }] }, at)).toEqual([{ op: 'update_profile', payload: { power_zones: [{ sport: 'CYCLING', ftp: 260 }] } }]);
  });
});
