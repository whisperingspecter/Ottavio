// The computer's status in the left-hand boxes, plus a few unprompted warnings.
import {$, fitCanvas, gauge, rows} from '../shared/page.js';
import {escapeHtml} from '../shared/text.js';

const GAUGE_SIZE = 100, HISTORY_LENGTH = 40, POLL_MS = 5000, WARNING_INTERVAL_MS = 20 * 60000;
const LOW_BATTERY = 15, LOW_DISK_GB = 10, BUSY_CPU = 90, BUSY_READINGS = 6;
const tint = value => value > 85 ? '#ff5050' : value > 60 ? '#ffc65c' : '#ebb45f';

export class SystemPanel {
  status = null;
  notesInFront = false;
  #shown = {cpu: 0, ram: 0};
  #cpuHistory = [];
  #lastWarning = {};
  #busyReadings = 0;

  /** warn(text) is called when there is something worth mentioning. */
  constructor(api, warn) {
    Object.assign(this, {api, warn});
    this.gauges = {cpu: fitCanvas($('#cpu'), GAUGE_SIZE, GAUGE_SIZE), ram: fitCanvas($('#ram'), GAUGE_SIZE, GAUGE_SIZE)};
  }

  async start() {
    setInterval(() => this.#poll(true), POLL_MS);
    await this.#poll(false);
  }

  async #poll(withWarnings) {
    let reading;
    try { reading = await this.api.json('system'); } catch { return; }   // the connection check deals with it
    const s = this.status = reading.status;
    this.notesInFront = reading.notesInFront;
    this.#cpuHistory = [...this.#cpuHistory, s.cpu].slice(-HISTORY_LENGTH);
    $('#pc-name').textContent = s.name;
    $('#disks').innerHTML = s.disks.map(d => `<div class="disk"><span>${escapeHtml(d.name)}</span><span>${d.freeGB} GB liberi</span><i style="width:${d.usedPercent}%"></i></div>`).join('');
    $('#system').innerHTML = rows([['Sistema', s.windows], ['Memoria', s.ramGB + ' GB'], ['Acceso da', s.uptime], ['Rete', s.network], ['Processi', s.processes],
      ...s.battery === null ? [] : [['Batteria', `${s.battery}%${s.charging ? ' · in carica' : ''}`]]]);
    $('#cpu-history').innerHTML = this.#cpuHistory.map(v => `<i style="height:${Math.max(3, v)}%"></i>`).join('');
    if (withWarnings) this.#check(s);
  }

  #check(s) {
    if (s.battery !== null && !s.charging && s.battery <= LOW_BATTERY) this.#warnOnce('battery', `Signore, la batteria è al ${s.battery}%. Le suggerirei di collegare il caricatore.`);
    for (const d of s.disks) if (d.freeGB < LOW_DISK_GB) this.#warnOnce('disk ' + d.name, `Signore, sul disco ${d.name[0]} restano solo ${d.freeGB} GB liberi. Se lo desidera, individuo cosa occupa più spazio.`);
    this.#busyReadings = s.cpu > BUSY_CPU ? this.#busyReadings + 1 : 0;
    if (this.#busyReadings >= BUSY_READINGS) this.#warnOnce('cpu', 'Signore, il processore lavora oltre il 90% da mezzo minuto. Vuole che individui il responsabile?');
  }

  #warnOnce(kind, text) {
    if (Date.now() - (this.#lastWarning[kind] ?? 0) < WARNING_INTERVAL_MS) return;
    this.#lastWarning[kind] = Date.now();
    this.warn(text);
  }

  frame(time, entry) {
    for (const name of ['cpu', 'ram']) {
      this.#shown[name] += ((this.status?.[name] ?? 0) - this.#shown[name]) * .08;
      const value = this.#shown[name] * entry;
      gauge(this.gauges[name], GAUGE_SIZE, value, tint(value), time, name.toUpperCase());
    }
  }
}
