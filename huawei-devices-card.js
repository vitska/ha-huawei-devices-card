/**
 * Huawei devices card — lists the client devices the Huawei mesh reports,
 * with the live download/upload rate per device.
 *
 * Data source: the `known devices` diagnostic sensor of the Huawei Mesh Router
 * integration (attribute `device_list`).
 */

const DEFAULT_ENTITY = "sensor.huawei_router_known_devices";

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));

const formatRate = (value) => {
  const rate = Number(value) || 0;
  if (rate >= 1024) return `${(rate / 1024).toFixed(1)} MB/s`;
  if (rate >= 100) return `${rate.toFixed(0)} kB/s`;
  return `${rate.toFixed(1)} kB/s`;
};

class HuaweiDevicesCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = undefined;
    this._sortKey = "download";
    this._sortDir = "desc";
    // Delegated: survives the innerHTML rebuilds done by _render().
    this.shadowRoot.addEventListener("click", (event) => this._onClick(event));
  }

  static getStubConfig() {
    return { entity: DEFAULT_ENTITY, sort: "download" };
  }

  set hass(hass) {
    this._hass = hass;
    const state = hass.states[this._config.entity];
    const signature = state
      ? `${state.state}|${state.last_updated}|${this._config.show_inactive}|${this._config.max_rows}`
      : "missing";
    if (signature === this._signature) return;
    this._signature = signature;
    this._render();
  }

  setConfig(config) {
    this._config = {
      entity: DEFAULT_ENTITY,
      title: "Router devices",
      show_inactive: false,
      show_ip: true,
      device_page: true,
      sort: "download",
      max_rows: 0,
      ...(config || {}),
    };
    const initial = ["download", "upload", "name"].includes(this._config.sort)
      ? this._config.sort
      : "download";
    this._sortKey = initial;
    this._sortDir = initial === "name" ? "asc" : "desc";
    this._signature = undefined;
    this._render();
  }

  _onClick(event) {
    const name = event.target?.closest?.("[data-device-mac]");
    if (name) {
      this._openDevice(name.dataset.deviceId, event);
      return;
    }
    const header = event.target?.closest?.("th[data-key]");
    if (header) this._onHeaderClick(event);
  }

  _deviceIdForMac(mac) {
    const needle = String(mac || "").toLowerCase();
    if (!needle) return undefined;
    for (const [deviceId, device] of Object.entries(this._hass?.devices ?? {})) {
      for (const connection of device.connections ?? []) {
        if (
          connection?.[0] === "mac" &&
          String(connection[1] || "").toLowerCase() === needle
        ) {
          return deviceId;
        }
      }
    }
    return undefined;
  }

  _openDevice(deviceId, event) {
    if (!deviceId) {
      // No matching device entry: open the source sensor instead of doing nothing.
      this._fireMoreInfo(this._config.entity);
      return;
    }

    const path = `/config/devices/device/${deviceId}`;
    if (event?.metaKey || event?.ctrlKey || event?.shiftKey) {
      window.open(path, "_blank");
      return;
    }
    window.history.pushState(null, "", path);
    window.dispatchEvent(
      new window.CustomEvent("location-changed", { detail: { replace: false } }),
    );
  }

  _fireMoreInfo(entityId) {
    this.dispatchEvent(
      new window.CustomEvent("hass-more-info", {
        detail: { entityId },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onHeaderClick(event) {
    const header = event.target?.closest?.("th[data-key]");
    if (!header) return;

    const key = header.dataset.key;
    if (key === this._sortKey) {
      this._sortDir = this._sortDir === "asc" ? "desc" : "asc";
    } else {
      this._sortKey = key;
      this._sortDir = key === "name" ? "asc" : "desc";
    }
    this._render();
  }

  getCardSize() {
    const state = this._hass?.states?.[this._config.entity];
    const rows = state?.attributes?.device_list?.length ?? 8;
    return Math.min(20, 3 + rows);
  }

  _devices() {
    const state = this._hass?.states?.[this._config.entity];
    const list = state?.attributes?.device_list;
    if (!Array.isArray(list)) return [];

    let devices = list.filter((device) =>
      this._config.show_inactive ? true : device.active,
    );

    const direction = this._sortDir === "asc" ? 1 : -1;
    devices = devices.sort((left, right) => {
      if (this._sortKey === "name") {
        return (
          direction *
          String(left.name ?? "").localeCompare(String(right.name ?? ""), undefined, {
            sensitivity: "base",
            numeric: true,
          })
        );
      }
      return direction * ((Number(left[this._sortKey]) || 0) - (Number(right[this._sortKey]) || 0));
    });

    const limit = Number(this._config.max_rows) || 0;
    return limit > 0 ? devices.slice(0, limit) : devices;
  }

  _render() {
    if (!this._hass) return;

    const state = this._hass.states[this._config.entity];
    const devices = this._devices();
    const downloadTotal = devices.reduce(
      (sum, device) => sum + (Number(device.download) || 0),
      0,
    );
    const uploadTotal = devices.reduce(
      (sum, device) => sum + (Number(device.upload) || 0),
      0,
    );

    const rows = devices
      .map((device) => {
        const name = escapeHtml(device.name || device.mac || "unknown");
        const deviceId = this._config.device_page
          ? this._deviceIdForMac(device.mac)
          : undefined;
        const meta = [
          this._config.show_ip ? device.ip : null,
          device.via && device.via !== "Primary router" ? device.via : null,
        ]
          .filter(Boolean)
          .map(escapeHtml)
          .join(" · ");
        const reserved = device.ip_source === "reserved";
        const sourceBadge = reserved
          ? `<span class="badge reserved" title="IP is reserved in the router">reserved</span>`
          : device.ip_source === "automatic"
            ? `<span class="badge auto" title="IP assigned automatically (DHCP)">auto</span>`
            : "";

        return `
          <tr>
            <td class="name">
              <div class="device${deviceId ? " linked" : ""}"
                   data-device-mac="${escapeHtml(device.mac || "")}"
                   ${deviceId ? `data-device-id="${escapeHtml(deviceId)}"` : ""}
                   title="${deviceId ? "Open device page" : "Open source sensor"}">${name}</div>
              ${meta || sourceBadge ? `<div class="meta">${meta}${meta && sourceBadge ? " " : ""}${sourceBadge}</div>` : ""}
            </td>
            <td class="rate down">${formatRate(device.download)}</td>
            <td class="rate up">${formatRate(device.upload)}</td>
          </tr>`;
      })
      .join("");

    const arrow = (key) =>
      key === this._sortKey ? (this._sortDir === "asc" ? " ▲" : " ▼") : "";

    const body = state
      ? devices.length
        ? `<table>
             <thead>
               <tr>
                 <th class="sortable" data-key="name">Device${arrow("name")}</th>
                 <th class="sortable rate" data-key="download">Down${arrow("download")}</th>
                 <th class="sortable rate" data-key="upload">Up${arrow("upload")}</th>
               </tr>
             </thead>
             <tbody>${rows}</tbody>
           </table>`
        : `<div class="empty">No active devices reported right now.</div>`
      : `<div class="empty">Entity <code>${escapeHtml(this._config.entity)}</code> not found.</div>`;

    this.shadowRoot.innerHTML = `
      <style>
        ha-card { padding: 12px 16px 8px; }
        .head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
        .title { font-size: 1.05rem; font-weight: 500; }
        .totals { font-size: 0.8rem; opacity: 0.7; white-space: nowrap; }
        table { width: 100%; border-collapse: collapse; margin-top: 6px; }
        th { text-align: left; font-size: 0.75rem; font-weight: 500; text-transform: uppercase;
             letter-spacing: 0.04em; opacity: 0.6; padding: 6px 4px; border-bottom: 1px solid var(--divider-color); }
        th.sortable { cursor: pointer; user-select: none; }
        th.sortable:hover { opacity: 0.95; color: var(--primary-color); }
        td { padding: 7px 4px; border-bottom: 1px solid var(--divider-color); vertical-align: top; }
        tr:last-child td { border-bottom: none; }
        .device { font-size: 0.9rem; }
        .device.linked { cursor: pointer; }
        .device.linked:hover { color: var(--primary-color); text-decoration: underline; }
        .meta { font-size: 0.75rem; opacity: 0.6; margin-top: 2px; }
        .badge { display: inline-block; font-size: 0.65rem; line-height: 1.4; padding: 0 5px;
                 border-radius: 8px; border: 1px solid currentColor; vertical-align: 1px; }
        .badge.reserved { color: var(--warning-color, #ff9800); opacity: 0.95; }
        .badge.auto { opacity: 0.55; }
        .rate { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .down { color: var(--success-color, #43a047); }
        .up { color: var(--info-color, #039be5); }
        .empty { padding: 16px 4px; opacity: 0.7; font-size: 0.9rem; }
      </style>
      <ha-card>
        <div class="head">
          <div class="title">${escapeHtml(this._config.title)}</div>
          <div class="totals">
            ${devices.length} device${devices.length === 1 ? "" : "s"} ·
            ↓ ${formatRate(downloadTotal)} · ↑ ${formatRate(uploadTotal)}
          </div>
        </div>
        ${body}
      </ha-card>`;
  }
}

customElements.define("huawei-devices-card", HuaweiDevicesCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "huawei-devices-card",
  name: "Huawei devices",
  description: "Active Huawei mesh clients with live download and upload rates.",
});
