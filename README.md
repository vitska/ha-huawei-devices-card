# Huawei devices card

A Lovelace card that lists the client devices your Huawei mesh reports, with
configurable columns: live rates, hourly/daily/monthly totals and address
details.

## Requirements

The [Huawei Mesh Router](https://github.com/vitska/ha-huawei-mesh-router)
integration — 0.11.0 or newer for the hourly/daily/monthly columns — which
exposes the `known devices` sensor and its `device_list` attribute.

## Install

HACS → **Custom repositories** → add
`https://github.com/vitska/ha-huawei-devices-card` as a **Dashboard** (plugin)
repository, then install it and reload your browser.

## Usage

```yaml
type: custom:huawei-devices-card
entity: sensor.huawei_router_known_devices
title: Router devices
columns:
  - download
  - upload
  - daily_down
  - daily_up
  - monthly_down
  - ip
  - source
```

## Columns

The device name is always the first column. Pick any of these for `columns`:

| Key | Meaning |
|---|---|
| `download`, `upload` | Live rate in kB/s |
| `hourly_down`, `hourly_up` | Bytes transferred in the current hour |
| `daily_down`, `daily_up` | Bytes transferred today |
| `monthly_down`, `monthly_up` | Bytes transferred this month |
| `ip`, `mac` | Address |
| `source` | `automatic` (DHCP) or `reserved` in the router |
| `via` | Mesh node the client is connected through |

A column may be written as a string or with a custom heading:

```yaml
columns:
  - download
  - { key: daily_down, label: Today in }
  - { key: daily_up, label: Today out }
```

Byte columns are auto-formatted (B / kB / MB / GB) and their tooltip shows the
exact byte count. The card header sums up to four numeric columns for the rows
currently shown.

## Options

| Option | Default | Description |
|---|---|---|
| `entity` | `sensor.huawei_router_known_devices` | Sensor that carries the `device_list` attribute |
| `title` | `Router devices` | Card header |
| `columns` | `[download, upload]` | Columns to show, in order |
| `show_inactive` | `false` | Also list known-but-disconnected devices (rates read 0) |
| `device_page` | `true` | Clicking a device name opens that device's page (`/config/devices/device/…`); `Ctrl`/`Cmd`/`Shift`-click opens it in a new tab |
| `sort` | first numeric column | Initial sort key: any column key or `name` |
| `sort_dir` | by column type | `asc` or `desc` |
| `max_rows` | `0` | Maximum rows; `0` shows every matching device |

Click a column header to sort by it; click it again to reverse the direction. The
active column shows ▲ or ▼.

Click a device name to open its device page — the card matches the row's MAC
against the device registry, so it works even when the router renames a client.
A device with no registry entry falls back to opening the source sensor.

When `ip`/`via` are not part of `columns`, they are shown under the device name
together with a **reserved** / **auto** badge for the IP source.

## Licence

MIT
