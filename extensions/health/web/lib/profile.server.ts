/** The stored Garmin profile and the profile writes, as the extension's role. */
import type { Sql } from '$shell';
import { queueWrite, writes } from './connectors.server';
import type { Write } from './connectors';
import { profileOf, writesOf, type GarminProfile, type ProfileChange } from './profile';

export const PROFILE_OPS = ['update_profile', 'refresh_profile', 'add_weight'];

export async function garminProfile(sql: Sql, profileId: string): Promise<GarminProfile | null> {
  const [row] = await sql`SELECT settings, hr_zones, power_zones, errors, fetched_at FROM health.garmin_profile WHERE profile_id = ${profileId}`;
  return profileOf(row as never);
}

/** The latest profile writes (newest first), for the page's "saving..." and "Garmin refused" lines. */
export async function profileWrites(sql: Sql, profileId: string, limit = 6): Promise<Write[]> {
  return (await writes(sql, profileId, { limit: 30 })).filter((w) => w.target === 'garmin' && PROFILE_OPS.includes(w.op)).slice(0, limit);
}

/** Queue a checked change; -> the write ids. */
export async function queueProfileChange(sql: Sql, profileId: string, change: ProfileChange, by: string): Promise<{ id: string; target: string; op: string }[]> {
  const ids = [];
  for (const w of writesOf(change)) ids.push({ id: await queueWrite(sql, profileId, 'garmin', w.op, w.payload, by), target: 'garmin', op: w.op });
  return ids;
}

export async function queueProfileRefresh(sql: Sql, profileId: string, by: string): Promise<string> {
  // One waiting refresh is enough.
  const [waiting] = await sql`SELECT id FROM health.outbox WHERE profile_id = ${profileId} AND op = 'refresh_profile' AND state = 'queued' LIMIT 1`;
  return waiting ? String(waiting.id) : queueWrite(sql, profileId, 'garmin', 'refresh_profile', {}, by);
}
