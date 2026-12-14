# Install an extension

Back to the [README](../README.md).

With the core installer (fresh machine):

```sh
curl -fsSL https://raw.githubusercontent.com/b-niamin/assistant/main/install.sh | sudo sh -s -- health training home monitor calendar
```

Into a running instance: System settings → Apps → Extend the system → Install. The host's updater runs
`ext install` within a minute. By hand, on the server, in the instance's folder:

```sh
sudo ./assistant.sh ext available
sudo ./assistant.sh ext install health
# background work (health's garmin-sync, the monitor's collector) starts in the worker by itself
```

`ext install` copies `extensions/<id>/` into the instance's `extensions/<id>/` and records this repo's
commit; `ext update <id>` takes a newer one, and `ext update --outdated` every installed one this repo has a
higher version of (what System settings → Updates → Apps: Automatic does).

`catalog.json` lists both kinds for the core's System settings → Extend the system; `node
scripts/build-catalog.mjs` remakes it from the folders when you add or change one.
