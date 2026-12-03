import pytest

from sync import garmin_profile as gp
from sync.outbox import Runner

SETTINGS = {"id": 1, "userData": {"gender": "MALE", "height": 180.0, "weight": 76000.0, "birthDate": "1985-04-02",
                                  "lactateThresholdHeartRate": 168, "measurementSystem": "metric"},
            "userSleep": {"sleepTime": 82800, "wakeTime": 25200, "defaultSleepTime": False}}
HR = [{"sport": "DEFAULT", "trainingMethod": "HR_MAX", "maxHeartRateUsed": 190, "restingHeartRateUsed": 48,
       "zone1Floor": 95, "zone2Floor": 114, "zone3Floor": 133, "zone4Floor": 152, "zone5Floor": 171, "changeState": "UNCHANGED"},
      {"sport": "RUNNING", "trainingMethod": "LACTATE_THRESHOLD", "lactateThresholdHeartRateUsed": 168, "maxHeartRateUsed": 190,
       "zone1Floor": 130, "zone2Floor": 141, "zone3Floor": 151, "zone4Floor": 161, "zone5Floor": 170}]
POWER = [{"sport": "CYCLING", "functionalThresholdPower": 250, **{f"zone{i}Floor": f for i, f in enumerate([0, 138, 188, 225, 263, 300, 375], 1)}}]


class FakeApi:
    def __init__(self):
        self.sent = []
        self.data = {gp.SETTINGS_PATH: SETTINGS, gp.HR_ZONES_PATH: HR, gp.POWER_ZONES_PATH: POWER}

    def read(self, api, path):
        return self.data[path]

    def write(self, api, path, method, body=None):
        self.sent.append((path, method, body))


def test_settings_keep_unknown_fields_and_change_only_the_asked_ones():
    body = gp.settings_body(SETTINGS, {"height_cm": 181.5, "lactate_threshold_hr": 170, "sleep_time": "22:30", "gender": None})
    assert body["id"] == 1 and body["userData"]["measurementSystem"] == "metric" and body["userData"]["weight"] == 76000.0
    assert body["userData"]["height"] == 181.5 and body["userData"]["lactateThresholdHeartRate"] == 170
    assert body["userSleep"] == {"sleepTime": 81000, "wakeTime": 25200, "defaultSleepTime": False}
    assert SETTINGS["userData"]["height"] == 180.0  # the stored object is not touched


@pytest.mark.parametrize("change, message", [
    ({"height_cm": 20}, "height_cm"), ({"gender": "x"}, "gender"), ({"birth_date": "02.04.1985"}, "birth_date"),
    ({"wake_time": "7am"}, "HH:MM"), ({"weight": 70}, "unknown setting"),
])
def test_settings_refuse_what_garmin_would(change, message):
    with pytest.raises(gp.ProfileError, match=message):
        gp.settings_body(SETTINGS, change)


def test_a_sport_without_zones_starts_from_the_default_ones():
    z = gp.hr_zone_body(HR, {"sport": "cycling", "max_hr": 185, "floors": [100, 120, 140, 155, 170]})
    assert z["sport"] == "CYCLING" and z["trainingMethod"] == "HR_MAX" and z["maxHeartRateUsed"] == 185
    assert [z[f"zone{i}Floor"] for i in range(1, 6)] == [100, 120, 140, 155, 170] and z["changeState"] == "CHANGED"
    assert gp.hr_zone_body(HR, {"sport": "RUNNING", "resting_hr": 45})["restingHrAutoUpdateUsed"] is False


def test_zone_floors_must_go_up_and_stay_under_the_max():
    with pytest.raises(gp.ProfileError, match="go up"):
        gp.hr_zone_body(HR, {"floors": [100, 100, 140, 155, 170]})
    with pytest.raises(gp.ProfileError, match="below the max"):
        gp.hr_zone_body(HR, {"max_hr": 165})
    with pytest.raises(gp.ProfileError, match="7 zone floors"):
        gp.power_zone_body(POWER, {"floors": [1, 2, 3]})


def test_update_sends_whole_objects_of_the_changed_parts_only():
    api = FakeApi()
    sent = gp.update(None, {"settings": {"birth_date": "1985-04-03"}, "power_zones": [{"ftp": 260}]}, read=api.read, write=api.write)
    assert sent == {"settings": ["birth_date"], "power_zones": ["CYCLING"]}
    (p1, m1, b1), (p2, m2, b2) = api.sent
    assert (p1, m1, b1["userData"]["birthDate"], b1["userSleep"]["wakeTime"]) == (gp.SETTINGS_PATH, "PUT", "1985-04-03", 25200)
    assert (p2, m2) == (gp.POWER_ZONES_WRITE, "PUT") and b2[0]["functionalThresholdPower"] == 260 and b2[0]["zone7Floor"] == 375


def test_fetch_keeps_going_when_a_part_fails():
    api = FakeApi()
    del api.data[gp.POWER_ZONES_PATH]
    snap = gp.fetch(None, read=api.read)
    assert snap["settings"] == SETTINGS and snap["power_zones"] is None and snap["errors"] == {"power_zones": "KeyError"}


class Store:
    def __init__(self):
        self.saved = []

    def put_garmin_profile(self, p, snap): self.saved.append((p, snap))


class Garmin:
    def _api_client(self, p): return object()


def test_the_runner_refuses_an_empty_or_bad_change_before_calling_garmin():
    r = Runner(Store(), Garmin(), lambda p: None)
    item = {"id": "x", "profile": "alex", "target": "garmin", "op": "update_profile"}
    assert r.run({**item, "payload": {}}) == ("failed", None, "nothing to change: give settings, hr_zones or power_zones")
    assert r.run({**item, "payload": {"hr_zones": [{"method": "VIBES"}]}})[2].startswith("method must be")
