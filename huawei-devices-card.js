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
  }

  static getStubConfig() {
    return { entity: DEFAULT_ENTITY, sort: "download" };
  }

  set hass(hass) {
    this._hass = hass;
    const state = hass.states[this._config.entity];
    const signature = state
      ? `${state.state}|${state.last_updated}|${this._config.show_inactive}|${this._config.sort}|${this._config.max_rows}`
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
      sort: "download",
      max_rows: 0,
      ...(config || {}),
    };
    this._signature = undefined;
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

    const key = ["download", "upload", "name"].includes(this._config.sort)
      ? this._config.sort
      : "download";
    devices = devices.sort((left, right) => {
      if (key === "name") {
        return String(left.name ?? "").localeCompare(String(right.name ?? ""));
      }
      return (Number(right[key]) || 0) - (Number(left[key]) || 0);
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
        const meta = [
          this._config.show_ip ? device.ip : null,
          device.via && device.via !== "Primary router" ? device.via : null,
        ]
          .filter(Boolean)
          .map(escapeHtml)
          .join(" · ");

        return `
          <tr>
            <td class="name">
              <div class="device">${name}</div>
              ${meta ? `<div class="meta">${meta}</div>` : ""}
            </td>
            <td class="rate down">${formatRate(device.download)}</td>
            <td class="rate up">${formatRate(device.upload)}</td>
          </tr>`;
      })
      .join("");

    const body = state
      ? devices.length
        ? `<table>
             <thead>
               <tr><th>Device</th><th class="rate">Down</th><th class="rate">Up</th></tr>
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
        td { padding: 7px 4px; border-bottom: 1px solid var(--divider-color); vertical-align: top; }
        tr:last-child td { border-bottom: none; }
        .device { font-size: 0.9rem; }
        .meta { font-size: 0.75rem; opacity: 0.6; margin-top: 2px; }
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
