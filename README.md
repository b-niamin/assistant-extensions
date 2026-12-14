<div align="center">

<img src="docs/mascot.svg" alt="Beni, the assistant's mascot: an orange jelly-bean runner in a sweatband" width="128" />

# Assistant extensions

Extensions for [Assistant](https://github.com/b-niamin/assistant).
`extensions/` holds ones you install as they are, and the working examples to start your own from.

[Ready to use](#ready-to-use) · [Install](#install) · [Write your own](#write-your-own)

</div>

## Ready to use

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/health.png"><img src="docs/screenshots/health.png" alt="Training &amp; Health Data: readiness, sleep, HRV, Body Battery and more" /></a>
      <h3><a href="extensions/health">Training &amp; Health Data</a></h3>
      Sleep, HRV, Body Battery, readiness and activities with route, laps and charts, synced from Garmin.<br />
      <sub><code>health</code> · native · per profile · needs a Garmin Connect account</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/training.png"><img src="docs/screenshots/training.png" alt="Training Plans: the week against a weekly goal, quick start and the week's workouts" /></a>
      <h3><a href="extensions/training">Training Plans</a></h3>
      Plans with one active, and workouts made of anything: a run, exercises from the library, the sauna. Sets, rest timer, the calendar.<br />
      <sub><code>training</code> · native · per profile</sub>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <a href="docs/screenshots/home.png"><img src="docs/screenshots/home.png" alt="Home: weather, lights, doors and windows, today's calendar" /></a>
      <h3><a href="extensions/home">Home</a></h3>
      Lights on, open doors and windows, camera alerts, weather with warnings and today's calendar.<br />
      <sub><code>home</code> · native · shared · needs Home Assistant</sub>
    </td>
    <td valign="top">
      <a href="docs/screenshots/monitor.png"><img src="docs/screenshots/monitor.png" alt="System monitor: CPU, memory, temperature, network, disks and their history" /></a>
      <h3><a href="extensions/monitor">System monitor</a></h3>
      CPU, memory, temperature, disks, network and containers of the machine the assistant runs on, with history.<br />
      <sub><code>monitor</code> · native · shared</sub>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <a href="docs/screenshots/calendar.png"><img src="docs/screenshots/calendar.png" alt="Calendar: a month with own entries, workouts, activities and subscribed calendars" /></a>
      <h3><a href="extensions/calendar">Calendar</a></h3>
      One calendar for the house: own entries, subscribed calendars (Google, iCloud, Outlook) and what the other apps put on it.<br />
      <sub><code>calendar</code> · native · shared</sub>
    </td>
    <td valign="top"></td>
  </tr>
</table>

<details>
<summary>More screenshots, light and dark</summary>

| Light | Dark |
|---|---|
| <img src="docs/screenshots/health.png" alt="Training & Health Data, light"> | <img src="docs/screenshots/health-dark.png" alt="Training & Health Data, dark"> |
| <img src="docs/screenshots/training.png" alt="Training, light"> | <img src="docs/screenshots/training-dark.png" alt="Training, dark"> |
| <img src="docs/screenshots/home.png" alt="Home, light"> | <img src="docs/screenshots/home-dark.png" alt="Home, dark"> |
| <img src="docs/screenshots/monitor.png" alt="System monitor, light"> | <img src="docs/screenshots/monitor-dark.png" alt="System monitor, dark"> |
| <img src="docs/screenshots/calendar.png" alt="Calendar, light"> | <img src="docs/screenshots/calendar-dark.png" alt="Calendar, dark"> |

An activity in Training & Health Data:

<img src="docs/screenshots/health-activity.png" alt="An activity: distance, pace, heart rate, route and charts">

</details>

<sub>Screenshots use demo data.</sub>

## Tools for Claude

Each extension adds tools to the assistant's MCP server, which Claude uses from claude.ai and the Claude
apps (the Claude connector):

| Extension | Reads | Writes |
|---|---|---|
| `health` | `health__overview`: latest metrics, daily series, recent activities, sources; `health__activities`, `health__writes` | `health__add_journal_entry`, `health__edit_activity`, `health__send_workout`, `health__remove_workout`, `health__add_weight`, `health__copy_weights_to_garmin`, `health__configure`, `health__sync_now` |
| `training` | `training__overview`: this week, plans, templates, best sets; `training__list_sessions`, `training__get_session`, `training__garmin_workout` | `training__create_plan`, `training__add_sessions`, `training__update_session`, `training__move_sessions`, `training__delete_sessions`, `training__log_session`, `training__mark_sent`, `training__save_template` and more |
| `home` | `home__overview`: lights, doors and windows, alerts, weather, today's calendar | `home__configure` (what the board watches; `home__entities` lists ids) |
| `calendar` | `calendar__overview`: the coming days from every app on the calendar; `calendar__entries` for any range | `calendar__add_entry`, `calendar__update_entry`, `calendar__remove_entry` |
| `monitor` | `monitor__overview`: CPU, memory, temperature, disks, network, containers now; `monitor__history` | none |

The contract (`web/tools.server.ts`, a read-only `overview`, one tool per write):
[spec 005](https://github.com/b-niamin/assistant/blob/main/specs/005-claude-tools.md).

Things with a date go on the shared calendar the same way: `web/calendar.server.ts` (training sessions, health
activities and Garmin plans, Home Assistant calendars), shown by the Calendar app
([spec 002, "Calendar entries"](https://github.com/b-niamin/assistant/blob/main/specs/002-extensions.md)).

## Install

With a new Assistant:

```sh
curl -fsSL https://raw.githubusercontent.com/b-niamin/assistant/main/install.sh | sudo sh -s -- health training home monitor calendar
```

In a running instance: **System settings → Apps → Extend the system**. New versions arrive by themselves
(System settings → Updates → Apps: Automatic) or with Update in System settings → Apps.
Command-line install and updates: [docs/install.md](docs/install.md).

## Write your own

Fork this repo (or keep your own extensions in a copy of it), point your server at it with
`EXTENSIONS_REPO=https://github.com/<you>/<repo>` in its `.env`, and work on your computer with the core
next to it:

```sh
git clone https://github.com/b-niamin/assistant
git clone https://github.com/<you>/assistant-extensions
cd assistant-extensions
npm run dev                          # the app at http://localhost:5173 (password "dev"), live reload
npm run check health                 # what CI checks: ext check, tests, types
npm run release health -m "..."      # version +1 (patch; minor, major), catalog.json, a commit
git push                             # the server installs it within minutes (or on Update)
```

A new extension: copy the folder of one that is close (`home`: a connected service with a token, `health`:
per-profile data with tiles, `calendar`: a shared one), or start from the core's template:
`EXTENSIONS_DIR=$PWD/extensions node ../assistant/scripts/ext.mjs new <id>`. Then add it in System settings →
Apps → Extend the system on the server. Claude Code (or another coding agent) in the core checkout follows
the `add-extension` and `new-extension` skills there, and reaches the running dev app's tools over MCP.

CI refuses a change to an extension whose `version` did not grow: servers install new code only with a
higher version. Folder layout: [docs/extension-layout.md](docs/extension-layout.md). Full contract:
[spec 002](https://github.com/b-niamin/assistant/blob/main/specs/002-extensions.md) and the development loop
in [docs/extensions.md](https://github.com/b-niamin/assistant/blob/main/docs/extensions.md#the-development-loop)
in the core repo.

## Languages

Every extension here speaks English and Polish. Texts sit in the code in English and are translated in
`i18n/<lang>.json` ([spec 007](https://github.com/b-niamin/assistant/blob/main/specs/007-languages.md)).
An extension that lacks a language of your instance shows its English texts there; `npm run check` checks
the Polish files. The store listing takes its name, description and `needs` from the same files.
