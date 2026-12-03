"""The Garmin user profile: body and sleep settings, heart-rate zones and power zones, read and written.

Reads are best-effort, each part on its own (a part Garmin does not answer stays as it was). Writes are
read-modify-write: the current object is fetched, only the asked fields change, and the whole object goes
back, so fields this app does not know about are kept. Weight is not here: on Garmin the profile weight is
the latest weigh-in, so it goes through the `add_weight` write.

ASSUMPTION (unverified against Garmin's own docs, like the workout paths): the paths and bodies used by
third-party clients (python-garminconnect, garminconnect-js): user-settings GET/PUT, heartRateZones GET and
PUT of the changed sports with changeState CHANGED, powerZones GET sports/all and PUT all. Garmin does
not recompute zone floors when a max or threshold changes, so floors are sent as given.
"""
from __future__ import annotations

import datetime as _dt
import re
from typing import Any, Callable

from garmin_core import garmy_client

SETTINGS_PATH = "/userprofile-service/userprofile/user-settings"
HR_ZONES_PATH = "/biometric-service/heartRateZones"
HR_ZONES_WRITE = "/biometric-service/heartRateZones/"
POWER_ZONES_PATH = "/biometric-service/powerZones/sports/all"
POWER_ZONES_WRITE = "/biometric-service/powerZones/all"

HR_METHODS = ("HR_MAX", "HR_RESERVE", "LACTATE_THRESHOLD")
GENDERS = ("MALE", "FEMALE")
HR_FLOORS = 5
POWER_FLOORS = 7


class ProfileError(ValueError):
    """A change Garmin would refuse anyway: said before anything is sent."""


def _read(api: Any, path: str) -> Any:
    return garmy_client.connectapi_write(api, path, "GET")


def fetch(api: Any, read: Callable[[Any, str], Any] = _read) -> dict[str, Any]:
    """-> {settings, hr_zones, power_zones, errors}; a part that failed is None and named in errors."""
    out: dict[str, Any] = {"errors": {}}
    for key, path in (("settings", SETTINGS_PATH), ("hr_zones", HR_ZONES_PATH), ("power_zones", POWER_ZONES_PATH)):
        try:
            out[key] = read(api, path)
        except Exception as e:  # noqa: BLE001 - one part missing is not the whole profile
            out[key] = None
            out["errors"][key] = getattr(e, "reason", None) or type(e).__name__
    return out


# -- settings ----------------------------------------------------------------------------------------
def _hhmm_to_seconds(v: str) -> int:
    m = re.fullmatch(r"([01]?\d|2[0-3]):([0-5]\d)", str(v).strip())
    if not m:
        raise ProfileError(f"time must be HH:MM, got {v!r}")
    return int(m[1]) * 3600 + int(m[2]) * 60


def settings_body(current: dict[str, Any], changes: dict[str, Any]) -> dict[str, Any]:
    """The whole user-settings object with `changes` applied. Keys: height_cm, birth_date, gender,
    lactate_threshold_hr, sleep_time, wake_time (HH:MM)."""
    body = dict(current or {})
    user = dict(body.get("userData") or {})
    sleep = dict(body.get("userSleep") or {})
    for key, value in changes.items():
        if value is None:
            continue
        if key == "height_cm":
            h = float(value)
            if not 50 <= h <= 260:
                raise ProfileError("height_cm must be 50-260")
            user["height"] = round(h, 1)
        elif key == "birth_date":
            try:
                d = _dt.date.fromisoformat(str(value))
            except ValueError as e:
                raise ProfileError("birth_date must be YYYY-MM-DD") from e
            if not _dt.date(1900, 1, 1) <= d <= _dt.date.today():
                raise ProfileError("birth_date out of range")
            user["birthDate"] = d.isoformat()
        elif key == "gender":
            g = str(value).upper()
            if g not in GENDERS:
                raise ProfileError("gender must be MALE or FEMALE")
            user["gender"] = g
        elif key == "lactate_threshold_hr":
            hr = int(value)
            if not 80 <= hr <= 230:
                raise ProfileError("lactate_threshold_hr must be 80-230")
            user["lactateThresholdHeartRate"] = hr
        elif key == "sleep_time":
            sleep["sleepTime"] = _hhmm_to_seconds(value)
        elif key == "wake_time":
            sleep["wakeTime"] = _hhmm_to_seconds(value)
        else:
            raise ProfileError(f"unknown setting {key}")
    body["userData"] = user
    if sleep:
        body["userSleep"] = sleep
    return body


# -- zones -------------------------------------------------------------------------------------------
def _floors(values: Any, n: int, low: int, high: int, what: str) -> list[int]:
    if not isinstance(values, list) or len(values) != n:
        raise ProfileError(f"{what} needs {n} zone floors")
    out = [int(round(float(v))) for v in values]
    if any(not low <= v <= high for v in out):
        raise ProfileError(f"{what} floors must be {low}-{high}")
    if any(b <= a for a, b in zip(out, out[1:])):
        raise ProfileError(f"{what} floors must go up from zone to zone")
    return out


def _pick(items: Any, sport: str) -> dict[str, Any]:
    items = items if isinstance(items, list) else []
    for z in items:
        if isinstance(z, dict) and str(z.get("sport") or "DEFAULT").upper() == sport:
            return dict(z)
    for z in items:  # a sport without its own zones starts from the default ones
        if isinstance(z, dict) and str(z.get("sport") or "DEFAULT").upper() == "DEFAULT":
            return {**z, "sport": sport}
    return {"sport": sport}


def hr_zone_body(current: Any, change: dict[str, Any]) -> dict[str, Any]:
    """One sport's heart-rate zones with `change` applied: sport, method, max_hr, resting_hr,
    lactate_threshold_hr, floors (5 bpm, zone 1..5)."""
    sport = str(change.get("sport") or "DEFAULT").upper()
    z = _pick(current, sport)
    if change.get("method") is not None:
        m = str(change["method"]).upper()
        if m not in HR_METHODS:
            raise ProfileError("method must be " + ", ".join(HR_METHODS))
        z["trainingMethod"] = m
    for key, field, low, high in (("max_hr", "maxHeartRateUsed", 100, 240), ("resting_hr", "restingHeartRateUsed", 25, 120),
                                  ("lactate_threshold_hr", "lactateThresholdHeartRateUsed", 80, 230)):
        if change.get(key) is not None:
            v = int(change[key])
            if not low <= v <= high:
                raise ProfileError(f"{key} must be {low}-{high}")
            z[field] = v
            if key == "resting_hr":
                z["restingHrAutoUpdateUsed"] = False
    if change.get("floors") is not None:
        for i, v in enumerate(_floors(change["floors"], HR_FLOORS, 30, 240, "heart rate"), start=1):
            z[f"zone{i}Floor"] = v
    top = z.get("maxHeartRateUsed")
    if top and z.get(f"zone{HR_FLOORS}Floor") and z[f"zone{HR_FLOORS}Floor"] >= top:
        raise ProfileError("zone 5 must start below the max heart rate")
    z["changeState"] = "CHANGED"
    return z


def power_zone_body(current: Any, change: dict[str, Any]) -> dict[str, Any]:
    """One sport's power zones with `change` applied: sport (CYCLING, RUNNING), ftp (W), floors (7 W)."""
    sport = str(change.get("sport") or "CYCLING").upper()
    z = _pick(current, sport)
    if change.get("ftp") is not None:
        ftp = int(change["ftp"])
        if not 30 <= ftp <= 800:
            raise ProfileError("ftp must be 30-800 W")
        z["functionalThresholdPower"] = ftp
    if change.get("floors") is not None:
        for i, v in enumerate(_floors(change["floors"], POWER_FLOORS, 0, 3000, "power"), start=1):
            z[f"zone{i}Floor"] = v
    z["changeState"] = "CHANGED"
    return z


def check(change: dict[str, Any]) -> None:
    """Raise ProfileError for a change that can be refused before anything is fetched."""
    if not isinstance(change, dict) or not any(change.get(k) for k in ("settings", "hr_zones", "power_zones")):
        raise ProfileError("nothing to change: give settings, hr_zones or power_zones")
    settings_body({}, change.get("settings") or {})
    for z in change.get("hr_zones") or []:
        hr_zone_body([], z)
    for z in change.get("power_zones") or []:
        power_zone_body([], z)


def update(api: Any, change: dict[str, Any], read: Callable[[Any, str], Any] = _read,
           write: Callable[..., Any] = garmy_client.connectapi_write) -> dict[str, Any]:
    """Apply {settings?, hr_zones?: [..], power_zones?: [..]} on Garmin; -> what was sent, per part."""
    check(change)
    sent: dict[str, Any] = {}
    if change.get("settings"):
        body = settings_body(read(api, SETTINGS_PATH) or {}, change["settings"])
        write(api, SETTINGS_PATH, "PUT", body)
        sent["settings"] = sorted(k for k, v in change["settings"].items() if v is not None)
    if change.get("hr_zones"):
        current = read(api, HR_ZONES_PATH)
        bodies = [hr_zone_body(current, z) for z in change["hr_zones"]]
        write(api, HR_ZONES_WRITE, "PUT", bodies)
        sent["hr_zones"] = [b["sport"] for b in bodies]
    if change.get("power_zones"):
        current = read(api, POWER_ZONES_PATH)
        bodies = [power_zone_body(current, z) for z in change["power_zones"]]
        write(api, POWER_ZONES_WRITE, "PUT", bodies)
        sent["power_zones"] = [b["sport"] for b in bodies]
    return sent


# -- stored copy ----------------------------------------------------------------------------------------
SAVE_SQL = """INSERT INTO health.garmin_profile (profile_id, settings, hr_zones, power_zones, errors, fetched_at)
VALUES (%s, %s, %s, %s, %s, now())
ON CONFLICT (profile_id) DO UPDATE SET
  settings = COALESCE(EXCLUDED.settings, health.garmin_profile.settings),
  hr_zones = COALESCE(EXCLUDED.hr_zones, health.garmin_profile.hr_zones),
  power_zones = COALESCE(EXCLUDED.power_zones, health.garmin_profile.power_zones),
  errors = EXCLUDED.errors, fetched_at = now()"""


def save_args(profile: str, snap: dict[str, Any]) -> tuple[Any, ...]:
    """Parameters of SAVE_SQL; a part Garmin did not answer keeps what was stored."""
    from psycopg.types.json import Jsonb

    def j(v: Any) -> Any:
        return None if v is None else Jsonb(v)

    return (profile, j(snap.get("settings")), j(snap.get("hr_zones")), j(snap.get("power_zones")), Jsonb(snap.get("errors") or {}))
