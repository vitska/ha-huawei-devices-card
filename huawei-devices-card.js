/**
 * Huawei devices card — lists the client devices the Huawei mesh reports,
 * with configurable columns (live rates, hourly/daily/monthly totals,
 * address details).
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

const formatBytes = (value) => {
  const bytes = Number(value) || 0;
  const units = ["B", "kB", "MB", "GB", "TB"];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  if (unit === 0) return `${Math.round(size)} B`;
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[unit]}`;
};

/** Column registry: key -> label, value type and accessor. */
const COLUMNS = {
  download: { label: "Down", kind: "rate", value: (d) => Number(d.download) || 0 },
  upload: { label: "Up", kind: "rate", value: (d) => Number(d.upload) || 0 },
  hourly_down: { label: "Hour ↓", kind: "bytes", value: (d) => Number(d.hourly_down) || 0 },
  hourly_up: { label: "Hour ↑", kind: "bytes", value: (d) => Number(d.hourly_up) || 0 },
  daily_down: { label: "Day ↓", kind: "bytes", value: (d) => Number(d.daily_down) || 0 },
  daily_up: { label: "Day ↑", kind: "bytes", value: (d) => Number(d.daily_up) || 0 },
  monthly_down: { label: "Month ↓", kind: "bytes", value: (d) => Number(d.monthly_down) || 0 },
  monthly_up: { label: "Month ↑", kind: "bytes", value: (d) => Number(d.monthly_up) || 0 },
  ip: { label: "IP", kind: "text", value: (d) => d.ip || "" },
  mac: { label: "MAC", kind: "text", value: (d) => d.mac || "" },
  source: { label: "IP source", kind: "text", value: (d) => d.ip_source || "unknown" },
  via: { label: "Via", kind: "text", value: (d) => d.via || "" },
};

const DEFAULT_COLUMNS = ["download", "upload"];

class HuaweiDevicesCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = undefined;
    this._sortKey = "download";
    this._sortDir = "desc";
    this.shadowRoot.addEventListener("click", (event) => this._onClick(event));
  }

  static getStubConfig() {
    return { entity: DEFAULT_ENTITY, columns: DEFAULT_COLUMNS };
  }

  set hass(hass) {
    this._hass = hass;
    const state = hass.states[this._config.entity];
    const signature = state ? `${state.state}|${state.last_updated}|${this._configKey()}` : "missing";
    if (signature === this._signature) return;
    this._signature = signature;
    this._render();
  }

  setConfig(config) {
    const columns = this._normalizeColumns(config?.columns);
    this._config = {
      entity: DEFAULT_ENTITY,
      title: "Router devices",
      show_inactive: false,
      device_page: true,
      sort: "download",
      sort_dir: undefined,
      max_rows: 0,
      ...(config || {}),
      columns,
    };

    const initial = this._config.sort === "name" || COLUMNS[this._config.sort] ? this._config.sort : "download";
    this._sortKey = initial;
    this._sortDir =
      this._config.sort_dir ??
      (initial === "name" || COLUMNS[initial]?.kind === "text" ? "asc" : "desc");
    this._signature = undefined;
    this._render();
  }

  _configKey() {
    return JSON.stringify(this._config.columns ?? []) + `|${this._config.show_inactive}|${this._config.max_rows}`;
  }

  _normalizeColumns(columns) {
    const requested = Array.isArray(columns) && columns.length ? columns : DEFAULT_COLUMNS;
    const result = [];
    for (const entry of requested) {
      const key = typeof entry === "string" ? entry : entry?.key;
      if (!COLUMNS[key]) continue;
      result.push({ key, label: (typeof entry === "object" && entry?.label) || COLUMNS[key].label });
    }
    return result.length ? result : DEFAULT_COLUMNS.map((key) => ({ key, label: COLUMNS[key].label }));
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

    const numeric = this._sortKey === "name" ? "text" : COLUMNS[this._sortKey]?.kind ?? "rate";
    const direction = this._sortDir === "asc" ? 1 : -1;
    const value =
      this._sortKey === "name" ? (device) => device.name : COLUMNS[this._sortKey]?.value ?? COLUMNS.download.value;

    let devices = list
      .filter((device) => (this._config.show_inactive ? true : device.active))
      .sort((left, right) => {
        if (numeric === "text") {
          return direction * String(value(left) ?? "").localeCompare(String(value(right) ?? ""), undefined, {
            sensitivity: "base",
            numeric: true,
          });
        }
        return direction * ((Number(value(left)) || 0) - (Number(value(right)) || 0));
      });

    const limit = Number(this._config.max_rows) || 0;
    return limit > 0 ? devices.slice(0, limit) : devices;
  }

  _deviceIdForMac(mac) {
    const needle = String(mac || "").toLowerCase();
    if (!needle) return undefined;
    for (const [deviceId, device] of Object.entries(this._hass?.devices ?? {})) {
      for (const connection of device.connections ?? []) {
        if (connection?.[0] === "mac" && String(connection[1] || "").toLowerCase() === needle) {
          return deviceId;
        }
      }
    }
    return undefined;
  }

  _onClick(event) {
    const name = event.target?.closest?.("[data-device-mac]");
    if (name) {
      this._openDevice(name.dataset.deviceId, event);
      return;
    }
    const header = event.target?.closest?.("th[data-key]");
    if (header) {
      const key = header.dataset.key;
      if (key === this._sortKey) {
        this._sortDir = this._sortDir === "asc" ? "desc" : "asc";
      } else {
        this._sortKey = key;
        this._sortDir = key === "name" || COLUMNS[key]?.kind === "text" ? "asc" : "desc";
      }
      this._render();
    }
  }

  _openDevice(deviceId, event) {
    if (!deviceId) {
      this._fireMoreInfo(this._config.entity);
      return;
    }
    const path = `/config/devices/device/${deviceId}`;
    if (event?.metaKey || event?.ctrlKey || event?.shiftKey) {
      window.open(path, "_blank");
      return;
    }
    window.history.pushState(null, "", path);
    window.dispatchEvent(new window.CustomEvent("location-changed", { detail: { replace: false } }));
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

  _formatCell(column, device) {
    const definition = COLUMNS[column.key];
    if (column.key === "source") {
      const value = device.ip_source;
      if (value === "reserved") {
        return `<span class="badge reserved" title="IP is reserved in the router">reserved</span>`;
      }
      if (value === "automatic") {
        return `<span class="badge auto" title="IP assigned automatically (DHCP)">auto</span>`;
      }
      return escapeHtml(value || "unknown");
    }
    const raw = definition.value(device);
    if (definition.kind === "rate") return formatRate(raw);
    if (definition.kind === "bytes") return formatBytes(raw);
    return escapeHtml(raw);
  }

  _cellTitle(column, device) {
    const definition = COLUMNS[column.key];
    if (column.key === "source") {
      const value = device.ip_source;
      if (value === "reserved") return "IP is reserved in the router";
      if (value === "automatic") return "IP assigned automatically (DHCP)";
      return "IP source unknown";
    }
    if (definition.kind === "bytes") return `${Number(definition.value(device)) || 0} bytes`;
    if (definition.kind === "rate") return `${Number(definition.value(device)) || 0} kB/s`;
    return "";
  }

  _render() {
    if (!this._hass) return;

    const state = this._hass.states[this._config.entity];
    const devices = this._devices();
    const columns = this._config.columns;
    const showMetaAddress = !columns.some((column) => ["ip", "via"].includes(column.key));
    const showSourceBadge = !columns.some((column) => column.key === "source");

    const numericColumns = columns.filter((column) => COLUMNS[column.key].kind !== "text");
    const totals = numericColumns
      .slice(0, 4)
      .map((column) => {
        const definition = COLUMNS[column.key];
        const sum = devices.reduce((total, device) => total + (Number(definition.value(device)) || 0), 0);
        const text = definition.kind === "rate" ? formatRate(sum) : formatBytes(sum);
        return `${column.label} ${text}`;
      })
      .join(" · ");

    const header = columns
      .map((column) => {
        const arrow = column.key === this._sortKey ? (this._sortDir === "asc" ? " ▲" : " ▼") : "";
        const align = COLUMNS[column.key].kind === "text" ? "" : " rate";
        return `<th class="sortable${align}" data-key="${column.key}">${escapeHtml(column.label)}${arrow}</th>`;
      })
      .join("");

    const rows = devices
      .map((device) => {
        const name = escapeHtml(device.name || device.mac || "unknown");
        const deviceId = this._config.device_page ? this._deviceIdForMac(device.mac) : undefined;

        const metaParts = [];
        if (showMetaAddress) {
          if (device.ip) metaParts.push(escapeHtml(device.ip));
          if (device.via && device.via !== "Primary router") metaParts.push(escapeHtml(device.via));
        }
        let badge = "";
        if (showSourceBadge && device.ip_source === "reserved") {
          badge = `<span class="badge reserved" title="IP is reserved in the router">reserved</span>`;
        } else if (showSourceBadge && device.ip_source === "automatic") {
          badge = `<span class="badge auto" title="IP assigned automatically (DHCP)">auto</span>`;
        }
        const meta = metaParts.join(" · ");

        const cells = columns
          .map((column) => {
            const definition = COLUMNS[column.key];
            const align = definition.kind === "text" ? "" : " rate";
            // Keep the semantic colour of the live rates.
            const emphasis =
              column.key === "download" ? " down" : column.key === "upload" ? " up" : "";
            const title = this._cellTitle(column, device);
            const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
            return `<td class="cell${align}${emphasis}"${titleAttr}>${this._formatCell(column, device)}</td>`;
          })
          .join("");

        return `
          <tr>
            <td class="name">
              <div class="device${deviceId ? " linked" : ""}"
                   data-device-mac="${escapeHtml(device.mac || "")}"
                   ${deviceId ? `data-device-id="${escapeHtml(deviceId)}"` : ""}
                   title="${deviceId ? "Open device page" : "Open source sensor"}">${name}</div>
              ${meta || badge ? `<div class="meta">${meta}${meta && badge ? " " : ""}${badge}</div>` : ""}
            </td>
            ${cells}
          </tr>`;
      })
      .join("");

    const body = state
      ? devices.length
        ? `<div class="table-scroll"><table>
             <thead><tr><th class="sortable name-col" data-key="name">Device${
               this._sortKey === "name" ? (this._sortDir === "asc" ? " ▲" : " ▼") : ""
             }</th>${header}</tr></thead>
             <tbody>${rows}</tbody>
           </table></div>`
        : `<div class="empty">No active devices reported right now.</div>`
      : `<div class="empty">Entity <code>${escapeHtml(this._config.entity)}</code> not found.</div>`;

    this.shadowRoot.innerHTML = `
      <style>
        ha-card { padding: 12px 16px 8px; }
        .head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
        .title { font-size: 1.05rem; font-weight: 500; }
        .totals { font-size: 0.78rem; opacity: 0.7; white-space: nowrap; }
        .table-scroll { overflow-x: auto; }
        table { width: 100%; border-collapse: collapse; margin-top: 6px; }
        th { text-align: left; font-size: 0.75rem; font-weight: 500; text-transform: uppercase;
             letter-spacing: 0.04em; opacity: 0.6; padding: 6px 4px; border-bottom: 1px solid var(--divider-color); white-space: nowrap; }
        th.sortable { cursor: pointer; user-select: none; }
        th.sortable:hover { opacity: 0.95; color: var(--primary-color); }
        th.rate { text-align: right; }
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
        .cell.rate { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
        td.down { color: var(--success-color, #43a047); }
        td.up { color: var(--info-color, #039be5); }
        .empty { padding: 16px 4px; opacity: 0.7; font-size: 0.9rem; }
      </style>
      <ha-card>
        <div class="head">
          <div class="title">${escapeHtml(this._config.title)}</div>
          <div class="totals">
            ${devices.length} device${devices.length === 1 ? "" : "s"}${totals ? ` · ${totals}` : ""}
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
  description:
    "Huawei mesh clients with configurable columns: live rates, hourly/daily/monthly totals and address details.",
});
