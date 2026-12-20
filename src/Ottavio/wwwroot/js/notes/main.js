// The notes page: the map, the commands and dictated notes.
import {Assistant} from '../shared/assistant.js';
import {$} from '../shared/page.js';
import {escapeHtml, normalize} from '../shared/text.js';
import {beep} from '../shared/sounds.js';
import {COMMANDS, describe, isNoteTitle} from './commands.js';
import {Renderer} from './renderer.js';
import {Graph, ROOT_SECTOR} from './graph.js';
import {obsidianUrl, Panels} from './panels.js';
import {View} from './view.js';

/** Words that show the user already asked to open something, so Claude's command needs no confirmation. */
const OPEN_VERBS = /\b(apri|aprimi|avvia|lancia|vai|portami|mostrami)\b/;
const CONFIRMATION_TIMEOUT_MS = 25000, FOCUS_REPORT_MS = 10000;

class NotesPage extends Assistant {
  awaitingDictation = false;
  dragging = false;
  #pendingOpen = null;
  #confirmTimer = 0;
  #history = [];
  #enteredAt = 0;

  constructor() { super('notes', {permissions: 'read'}); }

  get time() { return performance.now() / 1000; }
  get awaitingAnswer() { return this.awaitingDictation || !!this.#pendingOpen; }

  // ---- map ----

  async prepare() {
    this.bindPreference('#s-permissions', 'permissions', 'value', () =>
      this.say(this.preferences.permissions === 'write' ? 'Da ora posso creare e modificare le note, signore.' : 'Torno in sola lettura, signore.'));
    $('#s-new').onclick = () => this.newConversation();
    this.panels = new Panels({
      select: id => this.select(this.graph.byId.get(id)),
      toggleSector: sector => this.toggleSector(sector),
    });
    await this.#loadMap();
    this.#bindMap();
    this.#bindSuggestions();
    this.#reportFocus();
    requestAnimationFrame(() => this.#frame());
  }

  async #loadMap() {
    try { this.graph = new Graph(await this.api.json('map')); }
    catch { this.graph = new Graph({vault: '', generatedAt: new Date().toISOString().slice(0, 16), nodes: [], edges: []}); this.mapMissing = true; }
    this.view = new View(this.graph);
    if (this.renderer) this.renderer.view = this.view; else this.renderer = new Renderer(this.view);
    this.#history = [];
    this.panels.fill(this.graph);
    this.panels.showCard(null);
    this.#markButtons();
  }

  startupSteps() { return ['Lucido l\'argenteria', 'Apro lo schedario delle note', 'Seguo i collegamenti', 'Preparo la voce']; }

  introduction() {
    if (this.mapMissing) return 'Non riesco a leggere la cartella delle note: la controlli nel file delle impostazioni.';
    const {notes, linkCount, orphans} = this.graph;
    const isolated = orphans.length === 1 ? ' Una nota è isolata.' : orphans.length ? ` ${orphans.length} note sono isolate.` : '';
    return `${notes.length} note e ${linkCount} collegamenti.${isolated}`;
  }

  onStart() {
    this.#enteredAt = this.time;
    this.view.revealAll(this.time);
  }

  #frame() {
    requestAnimationFrame(() => this.#frame());   // booked first, so one failed frame cannot stop the animation
    const voice = this.speaker.animate(), entry = this.started ? Math.min(1, (this.time - this.#enteredAt) / 1.8) : 0;
    this.view.step(this.time, this.dragging);
    this.renderer.frame(this.time, voice);
    this.panels.frame(this.time, this, 1 - (1 - entry) ** 3);
    const date = this.view.timelineDate;
    if (date !== $('#timeline-date').textContent) { $('#timeline-date').textContent = date; this.#markButtons(); }
  }

  async reloadMap() {
    this.say('Rileggo le note, signore.');
    this.mapMissing = false;
    await this.#loadMap();
    this.view.revealAll(this.time);
    this.say(this.introduction());
  }

  select(node, {goingBack = false} = {}) {
    const previous = this.view.selected;
    if (node && previous && previous !== node && !goingBack) this.#history.push(previous);
    this.view.select(node, this.time);
    this.panels.showCard(node);
    this.panels.markSectors(this.view.hiddenSectors);
    this.#markButtons();
    this.updateMode();
    if (node) beep(880, .05);
  }

  back() {
    const previous = this.#history.pop();
    if (!previous) return this.say('Non ci sono note precedenti, signore.');
    this.select(previous, {goingBack: true});
    this.say(`Torno a ${previous.title}.`);
  }

  overview() { this.select(null); this.view.overview(); }
  setRotation(on) { this.view.rotate = on; this.#markButtons(); }

  showFolders(on) {
    this.view.folders = on;
    if (!on && this.view.selected?.kind === 'folder') this.select(null);
    this.view.reheat(.8);
    this.#markButtons();
  }

  showAll() { this.view.highlighted = null; this.#hideSectors(new Set()); }
  isolate(sector) { this.select(null); this.#hideSectors(new Set(this.graph.sectors.filter(s => s !== sector && s !== ROOT_SECTOR))); }

  toggleSector(sector, hide = !this.view.hiddenSectors.has(sector)) {
    const hidden = new Set(this.view.hiddenSectors);
    if (hide) hidden.add(sector); else hidden.delete(sector);
    this.#hideSectors(hidden);
  }

  #hideSectors(hidden) {
    this.view.hiddenSectors = hidden;
    if (this.view.selected && hidden.has(this.view.selected.sector)) this.select(null);
    this.view.reheat();
    this.panels.markSectors(hidden);
    this.updateMode();
  }

  toggleTimeline() {
    if (this.view.timelineRunning) this.view.stopTimeline(this.time);
    else this.say(`Ecco come sono cresciute le sue note: ${this.view.startTimeline(this.time)}, in ordine di creazione.`);
    this.#markButtons();
  }

  #markButtons() {
    $('#b-rotate').classList.toggle('active', this.view.rotate);
    $('#b-folders').classList.toggle('active', this.view.folders);
    $('#b-timeline').classList.toggle('active', this.view.timelineRunning);
  }

  updateMode() {
    const {view} = this;
    if (!view) return;
    $('#mode').textContent = view.neighborsOnly ? 'Solo questa nota' : view.selected ? 'Nota scelta' : view.hiddenSectors.size ? 'Settori filtrati' : 'Panoramica';
  }

  // ---- commands ----

  handleCommand(phrase, raw) {
    if (this.#pendingOpen) {
      if (/^(si|conferma|confermo|procedi|vai|ok|okay|certo|apri)\b/.test(phrase)) return this.#answerConfirmation(true);
      if (/^(no|annulla|lascia stare|niente)\b/.test(phrase)) return this.#answerConfirmation(false);
    }
    if (this.awaitingDictation) {
      this.awaitingDictation = false;
      if (/^(annulla|lascia stare|niente)$/.test(phrase)) this.say('Come desidera, signore.'); else this.saveToInbox(raw);
      return true;
    }
    for (const [pattern, action] of COMMANDS) {
      const match = phrase.match(pattern);
      if (match && action(this, match, raw) !== false) return true;
    }
    return isNoteTitle(this, phrase);
  }

  question(text) { return {...super.question(text), allowWrites: this.preferences.permissions === 'write'}; }

  /** A plain «Ottavio» belongs to the PC page when it is open and this one is not in front. */
  isMine() { return !this.claude.pcPageOpen || document.hasFocus(); }

  async saveToInbox(text) {
    try { await this.api.request('inbox', {text}); this.say('Annotato, signore. Lo trova nella cartella inbox.'); }
    catch { this.say('Temo di non essere riuscito a salvare l\'appunto, signore.'); }
  }

  findProgram(name) {
    const wanted = normalize(name).replace(/^(il|la|lo|l) /, '');
    return this.claude.programs?.find(p => wanted === normalize(p)) ?? null;
  }

  /** target: {url} | {app} | {folder}. */
  async open(target, message) {
    try { await this.api.request('open', target); if (message) this.say(message); }
    catch { this.say('Temo di non esserci riuscito, signore.'); }
  }

  openInObsidian(node) {
    if (node.kind === 'folder') return this.say('Le cartelle si aprono dal pannello di Obsidian, signore.');
    this.say(`Apro ${node.title} in Obsidian.`);
    location.href = obsidianUrl(this.graph.vault, node);
  }

  // ---- commands Claude writes into its answer ----

  onClaudeCommand(name, value) {
    const node = this.graph.byId.get(value) ?? this.graph.byId.get(value + '.md') ?? this.graph.find(value)?.node;
    if (name === 'show' && node) this.select(node);
    else if (name === 'open-note' && node && node.kind !== 'folder') { this.select(node); location.href = obsidianUrl(this.graph.vault, node); }
    else if (name === 'open-url' && URL.canParse(value)) this.#confirmOpen(`Apro ${new URL(value).hostname}?`, {url: value});
    else if (name === 'open-app' && this.findProgram(value)) this.#confirmOpen(`Apro ${value}?`, {app: this.findProgram(value)});
    else if (name === 'open-folder') this.#confirmOpen(`Apro la cartella ${value}?`, {folder: value});
  }

  /** If the user asked to open something, go ahead; otherwise the idea is Claude's, so ask first. */
  #confirmOpen(prompt, target) {
    if (OPEN_VERBS.test(this.lastPhrase ?? '')) return this.open(target);
    this.#pendingOpen = target;
    $('#confirm-text').textContent = prompt;
    $('#confirm').classList.add('open');
    clearTimeout(this.#confirmTimer);
    this.#confirmTimer = setTimeout(() => this.#closeConfirmation(), CONFIRMATION_TIMEOUT_MS);
  }

  #closeConfirmation() {
    const target = this.#pendingOpen;
    this.#pendingOpen = null;
    clearTimeout(this.#confirmTimer);
    $('#confirm').classList.remove('open');
    return target;
  }

  #answerConfirmation(yes) {
    const target = this.#closeConfirmation();
    if (yes) this.open(target, 'Fatto, signore.'); else this.say('Come desidera, signore.');
    return true;
  }

  // ---- mouse, keys and command bar ----

  #bindMap() {
    const map = $('#map'), tooltip = $('#node-tooltip'), pointers = new Map();
    let travelled = 0, pinchStart = 0;
    const pinchDistance = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const release = event => { pointers.delete(event.pointerId); this.dragging = pointers.size > 0; pinchStart = 0; };
    map.addEventListener('pointerdown', event => {
      map.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
      this.dragging = true;
      travelled = 0;
    });
    map.addEventListener('pointermove', event => {
      const previous = pointers.get(event.pointerId), {clientX: x, clientY: y} = event;
      if (previous) {
        travelled += Math.abs(x - previous.x) + Math.abs(y - previous.y);
        pointers.set(event.pointerId, {x, y});
        if (pointers.size === 2) { if (pinchStart) this.view.zoomBy(pinchDistance() / pinchStart); pinchStart = pinchDistance(); }
        else this.view.orbit(x - previous.x, y - previous.y);
      }
      const node = previous ? null : this.view.nodeAt(x, y);
      this.view.hovered = node;
      map.style.cursor = node ? 'pointer' : '';
      tooltip.hidden = !node;
      if (node) { tooltip.textContent = node.title; tooltip.style.translate = `${x + 14}px ${y + 12}px`; }
    });
    map.addEventListener('pointerup', event => {
      release(event);
      if (travelled > 6) return;   // it was a drag, not a click
      const node = this.view.nodeAt(event.clientX, event.clientY);
      this.view.highlighted = null;
      if (node || this.view.selected) this.select(node);
    });
    map.addEventListener('pointercancel', release);
    map.addEventListener('dblclick', event => { const node = this.view.nodeAt(event.clientX, event.clientY); if (node) this.openInObsidian(node); });
    map.addEventListener('wheel', event => { this.view.zoomBy(event.deltaY > 0 ? .9 : 1.1); event.preventDefault(); }, {passive: false});

    $('#b-rotate').onclick = () => this.setRotation(!this.view.rotate);
    $('#b-folders').onclick = () => this.showFolders(!this.view.folders);
    $('#b-timeline').onclick = () => this.toggleTimeline();
    $('#b-overview').onclick = $('#card-close').onclick = () => this.overview();
    $('#card-read').onclick = () => this.run('leggi');
    $('#core').onclick = () => this.toggleMicrophone();
    $('#confirm-yes').onclick = () => this.#answerConfirmation(true);
    $('#confirm-no').onclick = () => this.#answerConfirmation(false);
  }

  onKey(key, event) {
    const buttons = {' ': '#b-rotate', s: '#b-folders', t: '#b-timeline', escape: '#b-overview'};
    if (!buttons[key]) return;
    event.preventDefault();
    $(buttons[key]).click();
  }

  #bindSuggestions() {
    const prompt = $('#prompt'), box = $('#suggestions');
    let found = [], index = -1;
    const render = () => {
      box.hidden = !found.length;
      box.innerHTML = found.map((n, i) => `<button class="item${i === index ? ' selected' : ''}" data-id="${escapeHtml(n.id)}"><span>${escapeHtml(n.title)}</span><em>${escapeHtml(n.sector)}</em></button>`).join('');
    };
    const go = node => { prompt.value = ''; prompt.dispatchEvent(new Event('input')); prompt.blur(); this.select(node); this.say(describe(this.graph, node)); };
    prompt.addEventListener('input', () => {
      found = this.graph.suggest(prompt.value);
      index = -1;
      this.view.highlighted = found.length ? new Set(found) : null;
      render();
    });
    prompt.addEventListener('keydown', event => {
      const step = {ArrowDown: 1, ArrowUp: -1}[event.key];
      if (step && found.length) { index = Math.max(-1, Math.min(found.length - 1, index + step)); render(); event.preventDefault(); }
      else if (event.key === 'Enter' && found[index]) { event.preventDefault(); go(found[index]); }
    }, {capture: true});
    prompt.addEventListener('blur', () => { box.hidden = true; });
    box.addEventListener('mousedown', ({target}) => { const item = target.closest('[data-id]'); if (item) go(this.graph.byId.get(item.dataset.id)); });
  }

  /** The PC page needs to know whether this one is in front, so it does not answer in its place. */
  #reportFocus() {
    const report = () => this.api.notify('focus', {active: document.hasFocus()});
    addEventListener('focus', report);
    addEventListener('blur', report);
    setInterval(report, FOCUS_REPORT_MS);
    report();
  }
}

new NotesPage().boot();
