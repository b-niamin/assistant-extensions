-- health/003: the Garmin user profile, as Garmin answers it (raw JSON, read by web/lib/profile.ts).
-- garmin-sync refreshes it on every pass; the connectors service after each profile write and when the
-- page asks (outbox op refresh_profile). Changes go through health.outbox (op update_profile, add_weight).
CREATE TABLE IF NOT EXISTS health.garmin_profile (
  profile_id   text PRIMARY KEY REFERENCES core.profiles(id) ON DELETE CASCADE,
  settings     jsonb,      -- /userprofile-service/userprofile/user-settings (userData, userSleep, ...)
  hr_zones     jsonb,      -- /biometric-service/heartRateZones: one object per sport
  power_zones  jsonb,      -- /biometric-service/powerZones/sports/all: one object per sport
  errors       jsonb NOT NULL DEFAULT '{}',   -- part -> why Garmin did not answer it on the last read
  fetched_at   timestamptz NOT NULL DEFAULT now()
);
