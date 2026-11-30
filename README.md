# Huawei devices card

A Lovelace card that lists the client devices your Huawei mesh reports, with the
live download and upload rate for each device.

## Requirements

The [Huawei Mesh Router](https://github.com/vitska/ha-huawei-mesh-router)
integration (0.10.4 or newer), which exposes the `known devices` sensor and its
`device_list` attribute.

## Install

HACS → **Custom repositories** → add
`https://github.com/vitska/ha-huawei-devices-card` as a **Dashboard** (plugin)
repository, then install it and reload your browser.

## Usage

```yaml
type: custom:huawei-devices-card
entity: sensor.huawei_router_known_devices
title: Router devices
```

| Option | Default | Description |
|---|---|---|
| `entity` | `sensor.huawei_router_known_devices` | Sensor that carries the `device_list` attribute |
| `title` | `Router devices` | Card header |
| `show_inactive` | `false` | Also list known-but-disconnected devices (rates read 0) |
| `show_ip` | `true` | Show the IP address under the device name |
| `device_page` | `true` | Clicking a device name opens that device's page (`/config/devices/device/…`); `Ctrl`/`Cmd`/`Shift`-click opens it in a new tab |
| `sort` | `download` | Initial sort: `download`, `upload`, or `name` |
| `max_rows` | `0` | Maximum rows; `0` shows every matching device |

Click a device name to open its device page — the card matches the row's MAC
against the device registry, so it works even when the router renames a client.
A device with no registry entry falls back to opening the source sensor.

Under each device name the card shows the IP and, from the integration's
`ip_source` field, a **reserved** badge when the address is reserved in the
router or a muted **auto** badge when it is assigned by DHCP.

Click a column header to sort by it; click the same header again to reverse the
direction. The header shows ▲ or ▼ for the active column. `sort` only sets the
initial order.

The header shows the device count and the summed download/upload rate of the
listed devices. Values come from the router's own host table and refresh with
each integration poll (30 s by default).

## Licence

MIT
