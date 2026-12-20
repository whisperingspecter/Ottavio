// Everything the two pages have in common: listening, speaking, asking Claude, settings and startup.
// Each page extends Assistant and overrides the hooks below with its own job.
import {escapeHtml, greeting, normalize, pick, welcome} from './text.js';
import {stripMarks} from './languages.js';
import {extractCommands, SentenceBuffer} from './sentence-buffer.js';
import {isEcho, parseWakeWord} from './wake-word.js';
import {SpeechListener} from './listener.js';
import {Speaker} from './speaker.js';
import {ApiClient} from './api.js';
import {beep} from './sounds.js';
import {$, loadPreferences, typeInto} from './page.js';

const HUSH = /\b(basta|stop|zitto|silenzio|fermo|fermati)\b/;
const NOT_LOGGED_IN = 'Non risulto collegato al suo account Claude, signore. Trova le istruzioni nelle impostazioni, l\'ingranaggio in basso a destra.';
const ONE_MOMENT = ['Un istante, signore.', 'Verifico subito.', 'Me ne occupo.'];
const STILL_WORKING = ['Ancora un momento, signore.', 'Quasi terminato.', 'Ci sto lavorando, signore.'];
const FILLER_AFTER_MS = 2200, STILL_WORKING_AFTER_MS = 15000, RECONNECT_NOTICE_AFTER_MS = 6000;

export class Assistant {
  claude = {claudeFound: false, loggedIn: false, programs: []};
  started = false;
  thinking = false;
  working = false;
  #request = null;
  #subtitleTimer = 0;
  #disconnectedSince = 0;

  constructor(workspace, extraDefaults = {}) {
    const asApp = new URLSearchParams(location.search).has('app');
    this.workspace = workspace;
    this.asApp = asApp;
    this.preferences = loadPreferences(workspace, {voice: '', rate: 1, speak: true, wakeWordOnly: true, micOnStart: asApp, model: 'sonnet', ...extraDefaults});
    this.api = new ApiClient(workspace);
    this.speaker = new Speaker(this.api, this.preferences, {isStreaming: () => this.busy, onChange: () => this.updateMode()});
    this.listener = new SpeechListener({
      partial: text => this.#onPartial(text),
      phrase: text => this.#onPhrase(text),
      change: () => this.#showMicrophone(),
      denied: () => this.say('Non ho il permesso di usare il microfono, signore. Può concederlo dal lucchetto nella barra degli indirizzi.'),
      offline: () => this.subtitle('Riconoscimento vocale senza rete: riprovo da solo…', 'draft'),
    });
  }

  // ---- hooks for the pages ----

  /** True if a phrase with no other hint belongs to this page. */
  isMine() { return true; }
  /** Tries the page's own commands; true if one matched. */
  handleCommand(_phrase, _raw) { return false; }
  /** True while the page waits for a specific answer, so it listens even without the wake word. */
  get awaitingAnswer() { return false; }
  updateMode() {}
  addMessage(_who, _text) {}
  onClaudeCommand(_name, _value) {}
  onToolUse(_use) {}
  onToolResult(_result) {}
  onInterrupted() {}
  onStatus(_status) {}
  onKey(_key, _event) {}
  onStart() {}
  async prepare() {}
  introduction() { return ''; }
  startupSteps() { return []; }

  // ---- speaking ----

  get busy() { return !!this.#request; }

  say(text) {
    const clean = stripMarks(text);
    this.speaker.silence();
    this.subtitle(clean, 'ottavio');
    this.addMessage('ottavio', clean);
    setTimeout(() => this.speaker.enqueue(text), 60);   // right after a cancel Edge drops the first sentence
  }

  /** who: 'user', 'ottavio' or 'draft' (a phrase still being heard). */
  subtitle(text, who, instant = who === 'draft') {
    const box = $('#subtitles'), line = document.createElement('span');
    clearTimeout(this.#subtitleTimer);
    line.className = who;
    box.style.opacity = 1;
    box.replaceChildren(line);
    if (instant) line.textContent = text; else typeInto(line, text, who === 'user' ? 8 : 22);
    if (who !== 'draft') this.#subtitleTimer = setTimeout(() => { box.style.opacity = 0; }, Math.max(4000, text.length * 75));
  }

  // ---- listening ----

  startMicrophone() {
    if (!SpeechListener.supported) return this.say('Il riconoscimento vocale non è disponibile in questo browser, signore. Le consiglio Microsoft Edge.');
    this.listener.start();
    beep(980, .08);
  }

  stopMicrophone() { this.listener.stop(); beep(420, .08); }

  toggleMicrophone() {
    if (this.listener.enabled) { this.stopMicrophone(); return this.say('Microfono disattivato.'); }
    this.startMicrophone();
    if (this.listener.enabled) this.say(this.preferences.wakeWordOnly ? 'In ascolto, signore. Mi chiami per nome.' : 'In ascolto, signore.');
  }

  get #isSpeaking() { return this.speaker.speaking || performance.now() - this.speaker.finishedAt < 500; }

  #onPartial(text) {
    if (this.#isSpeaking) {
      if (isEcho(text, this.speaker.spoken)) return;
      const hush = HUSH.test(normalize(text));
      if (hush || parseWakeWord(text).called) this.speaker.silence();   // the user can interrupt him while he speaks
      if (hush) this.interrupt();
    }
    this.subtitle(text + '…', 'draft');
  }

  #onPhrase(text) {
    if (this.#isSpeaking && isEcho(text, this.speaker.spoken)) return;
    const {called, target, rest} = parseWakeWord(text);
    const followUp = performance.now() < this.speaker.followUpUntil || this.busy || this.awaitingAnswer;
    const forTheOtherPage = target ? target !== this.workspace : called && !followUp && !this.isMine();
    if (forTheOtherPage || (this.preferences.wakeWordOnly && !called && !followUp)) return this.subtitle(text, 'draft');
    if (this.speaker.speaking) this.speaker.silence();
    beep(1100, .04, .02);
    if (rest) return this.run(rest);
    this.speaker.followUpUntil = performance.now() + 9000;
    this.say(pick(['Sì, signore?', 'Mi dica.', 'Al suo servizio.', 'Sono qui, signore.']));
  }

  // ---- running commands ----

  run(raw) {
    raw = raw.trim();
    const phrase = normalize(raw).replace(/\b(per favore|perfavore)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!phrase) return;
    this.lastPhrase = phrase;
    this.subtitle(raw, 'user');
    this.addMessage('user', raw);
    if (!this.handleCommand(phrase, raw) && !this.#handleSharedCommand(phrase)) this.ask(raw);
  }

  #handleSharedCommand(phrase) {
    const now = new Date();
    const commands = [
      [/^(stop|basta|annulla|fermati|ferma tutto|lascia stare|silenzio|zitto|taci)$/, () => { const wasBusy = this.busy; this.interrupt(); this.speaker.silence(); if (wasBusy) this.say('Interrotto, signore.'); }],
      [/^(nuova conversazione|ricominciamo|ricomincia|dimentica (tutto|la conversazione))/, () => this.newConversation()],
      [/(smetti|smettila) di ascoltare|spegni (il )?microfono|^non ascoltare/, () => { this.stopMicrophone(); this.say('Microfono disattivato. Prema V quando avrà bisogno di me.'); }],
      [/^(aiuto|comandi|cosa (sai|puoi) fare)$/, () => { $('#help').classList.add('open'); this.say('Ecco alcuni esempi, signore. Per tutto il resto me lo chieda pure a parole.'); }],
      [/^(che ore sono|che ora e)$/, () => this.say(`Sono le ${now.toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'})}, signore.`)],
      [/^(che giorno e( oggi)?|quanti ne abbiamo( oggi)?)$/, () => this.say(`Oggi è ${now.toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'})}.`)],
      [/^(ciao|buongiorno|buonasera|buon pomeriggio|salve)$/, () => this.say(`${greeting(now.getHours())}, signore. Cosa posso fare per lei?`)],
      [/^(chi sei|come ti chiami|presentati)$/, () => this.say('Ottavio, signore. Dietro le quinte sono Claude, l\'assistente di Anthropic.')],
      [/^(grazie|grazie mille|ottimo lavoro|bravo|ben fatto)$/, () => this.say(pick(['Dovere, signore.', 'È un piacere.', 'Sempre a disposizione.']))],
    ];
    const match = commands.find(([pattern]) => pattern.test(phrase));
    match?.[1]();
    return !!match;
  }

  newConversation() {
    this.interrupt();
    this.api.notify('new');
    this.say('Memoria della conversazione azzerata. Ricominciamo, signore.');
  }

  interrupt() {
    if (!this.#request) return;
    this.#request.abort();
    this.#request = null;
    this.api.notify('stop');
    this.#settle();
  }

  #settle() {
    this.thinking = this.working = false;
    this.onInterrupted();
    this.updateMode();
  }

  async ask(text) {
    if (!this.claude.loggedIn && !(await this.refreshStatus(true))) return this.say(NOT_LOGGED_IN);
    this.#request?.abort();   // the new question replaces the one in progress, on the server too
    this.speaker.silence();
    const request = this.#request = new AbortController(), buffer = new SentenceBuffer();
    let answer = '', started = false;
    this.thinking = true;
    this.speaker.followUpUntil = 0;
    this.speaker.lastSentenceAt = performance.now();
    this.updateMode();
    const filler = setTimeout(() => this.speaker.enqueue(pick(ONE_MOMENT)), FILLER_AFTER_MS);

    const speakChunk = chunk => {
      const {text: sentence, commands} = extractCommands(chunk);
      for (const {name, value} of commands) this.onClaudeCommand(name, value);
      if (!sentence) return;
      this.thinking = this.working = false;
      this.speaker.enqueue(sentence);
      answer = `${answer} ${stripMarks(sentence)}`.trim();
      this.subtitle(answer.length > 260 ? '…' + answer.slice(-260) : answer, 'ottavio', true);
      this.updateMode();
    };
    // one handler per Claude Code stream-json event type
    const handlers = {
      stream_event: ({event}) => {
        if (event.delta?.type === 'text_delta') { started = true; clearTimeout(filler); speakChunk(buffer.push(event.delta.text)); }
        else if (event.type === 'content_block_stop') speakChunk(buffer.flush());
      },
      assistant: ({message}) => {
        for (const use of message.content.filter(c => c.type === 'tool_use')) { this.working = true; this.onToolUse(use); this.updateMode(); }
      },
      user: ({message}) => {
        if (!Array.isArray(message.content)) return;
        for (const result of message.content.filter(c => c.type === 'tool_result')) this.onToolResult(result);
        this.working = false;
        this.thinking = true;
        this.updateMode();
      },
      result: ({result, is_error: isError}) => {
        if (isError && /not logged in|\/login|invalid api key|authentication/i.test(result)) { this.claude.loggedIn = false; speakChunk(NOT_LOGGED_IN); }
        else if (!started) speakChunk(result || 'Qualcosa è andato storto, signore.');
      },
    };

    try {
      for await (const event of this.api.events('ask', this.question(text), request.signal)) handlers[event.type]?.(event);
      speakChunk(buffer.flush());
    } catch (error) {
      if (error.name !== 'AbortError') speakChunk('Ho perso il collegamento con il server, signore. Sto tentando di ristabilirlo.');
    } finally {
      clearTimeout(filler);
      if (this.#request === request) {
        this.#request = null;
        this.#settle();
        this.speaker.finish();
        if (answer) this.addMessage('ottavio', answer);
      }
    }
  }

  question(text) { return {text, model: this.preferences.model}; }

  // ---- server connection ----

  async refreshStatus(recheck = false) {
    try {
      this.claude = await this.api.json('status' + (recheck ? '?refresh=true' : ''));
      this.onStatus(this.claude);
      this.#reconnected();
    } catch {
      this.claude = {...this.claude, loggedIn: false};
      this.#disconnectedSince ||= performance.now();
    }
    this.#showStatus();
    return this.claude.loggedIn;
  }

  #reconnected() {
    const longOutage = this.#disconnectedSince && performance.now() - this.#disconnectedSince > RECONNECT_NOTICE_AFTER_MS;
    this.#disconnectedSince = 0;
    if (longOutage && !this.busy) this.say('Collegamento ristabilito, signore.');
  }

  #showStatus() {
    const {claudeFound, loggedIn} = this.claude;
    $('#status').textContent = this.#disconnectedSince ? 'Riconnessione in corso…' : loggedIn ? 'Claude collegato' : 'Claude non collegato';
    $('#claude-status').innerHTML = this.#disconnectedSince ? '<b>Il server non risponde.</b> Riapra Ottavio dalla sua icona.'
      : !claudeFound ? '<b>Claude Code non trovato</b> su questo PC.'
      : !loggedIn ? '<b>Claude non collegato.</b> Esegua una volta «Ottavio.exe login», acceda nel browser e poi prema Ricontrolla.'
      : 'Claude collegato ✓';
  }

  // ---- settings ----

  async #loadVoices() {
    this.cloudVoices = await this.speaker.cloud.list();
    this.#listVoices();
  }

  #listVoices() {
    const chosen = this.speaker.chooseVoices(this.cloudVoices ?? []);
    const group = (name, options) => options.length ? `<optgroup label="${escapeHtml(name)}">${options.join('')}</optgroup>` : '';
    const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
    const services = Object.entries(Object.groupBy(this.cloudVoices ?? [], v => v.group)).map(([name, voices]) => group(name, voices.map(v => option(v.id, v.label))));
    const shortName = v => v.name.replace(/Microsoft |Online \(Natural\)|- .*$/g, '').replace(/\s+/g, ' ').trim() + (/multilingual/i.test(v.name) ? ' · multilingue' : '');
    $('#s-voice').innerHTML = services.join('') + group('Voci di Edge', this.speaker.voices.map(v => option(v.name, shortName(v))));
    $('#s-voice').value = chosen;
  }

  #bindSettings() {
    const bind = (id, name, property = 'value', after = () => {}) => {
      const control = $(id);
      control[property] = this.preferences[name];
      control.addEventListener('change', () => {
        this.preferences[name] = typeof this.preferences[name] === 'number' ? +control[property] : control[property];
        this.preferences.save();
        after();
      });
    };
    bind('#s-voice', 'voice', 'value', () => { this.#listVoices(); this.say('Ecco la mia nuova voce, signore. Prova di pronuncia: {en|Good morning}, {fr|savoir-faire}.'); });
    bind('#s-rate', 'rate', 'value', () => this.#listVoices());
    bind('#s-speak', 'speak', 'checked', () => this.speaker.silence());
    bind('#s-wake-word', 'wakeWordOnly', 'checked', () => this.#showMicrophone());
    bind('#s-mic', 'micOnStart', 'checked');
    bind('#s-model', 'model');
    this.bindPreference = bind;
    $('#s-test').onclick = () => this.say(`${greeting(new Date().getHours())}, signore. Sono Ottavio, al suo servizio. Le parole straniere le leggo da madrelingua: {en|machine learning}, {de|Kindergarten}.`);
    $('#s-recheck').onclick = async () => this.say(await this.refreshStatus(true) ? 'Collegamento con Claude attivo, signore.' : 'Il collegamento con Claude non è ancora attivo, signore.');
  }

  #bindControls() {
    const prompt = $('#prompt');
    prompt.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') prompt.blur();
      if (event.key !== 'Enter' || event.defaultPrevented || !prompt.value.trim()) return;
      const text = prompt.value;
      prompt.value = '';
      prompt.dispatchEvent(new Event('input'));
      prompt.blur();
      this.run(text);
    });
    for (const [button, popup] of [['#b-help', '#help'], ['#b-settings', '#settings'], ['#help-close', '#help']]) {
      $(button).onclick = () => $(popup).classList.toggle('open');
    }
    $('#mic').onclick = () => this.toggleMicrophone();
    $('#help').addEventListener('click', ({target}) => {
      if (!target.matches('.example')) return;
      $('#help').classList.remove('open');
      this.run(target.textContent);
    });
    addEventListener('keydown', event => {
      if (!this.started || event.ctrlKey || event.altKey || event.metaKey || event.target.matches('input, select')) return;
      if (event.key === '/') { prompt.focus(); event.preventDefault(); }
      else if (event.key === '?') $('#b-help').click();
      else if (event.key.toLowerCase() === 'v') this.toggleMicrophone();
      else if (event.key === 'Escape') { for (const popup of document.querySelectorAll('.popup')) popup.classList.remove('open'); this.onKey('escape', event); }
      else this.onKey(event.key.toLowerCase(), event);
    });
  }

  #showMicrophone() {
    const {enabled} = this.listener;
    $('#mic').classList.toggle('on', enabled);
    $('#mic-label').classList.toggle('on', enabled);
    $('#mic-label').textContent = enabled ? `● In ascolto${this.preferences.wakeWordOnly ? ' · dica «Ottavio…»' : ''}` : '◌ Microfono spento · prema V';
    this.updateMode();
  }

  #tickClock() {
    const now = new Date();
    $('#time').textContent = now.toLocaleTimeString('it-IT');
    $('#date').textContent = now.toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});
  }

  // ---- startup ----

  async boot() {
    this.#bindSettings();
    this.#bindControls();
    this.#tickClock();
    speechSynthesis.onvoiceschanged = () => this.#listVoices();
    setInterval(() => {
      this.#tickClock();
      this.speaker.watchdog();
      if (this.busy && this.working && !this.speaker.speaking && performance.now() - this.speaker.lastSentenceAt > STILL_WORKING_AFTER_MS) this.speaker.enqueue(pick(STILL_WORKING));
    }, 1000);
    setInterval(() => this.refreshStatus(), 10000);   // keeps Claude warm and notices when the server restarts

    const ready = Promise.all([this.prepare(), this.refreshStatus(), this.#loadVoices()]);
    for (const step of this.startupSteps()) {
      const line = document.createElement('div');
      $('#splash-text').append(line);
      typeInto(line, step.toUpperCase(), 10);
      await new Promise(resolve => setTimeout(resolve, 260));
    }
    await ready;
    if (this.asApp) return this.enter();
    $('#splash-go').classList.add('ready');
    $('#splash').addEventListener('click', () => this.enter(), {once: true});
  }

  enter() {
    if (this.started) return;
    this.started = true;
    document.body.classList.add('ready');
    $('#splash').classList.add('gone');
    setTimeout(() => $('#splash').remove(), 1100);
    beep(520, .25, .04);
    this.onStart();
    const claude = this.claude.loggedIn ? '' : ' Il collegamento con Claude non è ancora attivo: trova le istruzioni nelle impostazioni.';
    setTimeout(() => this.say(`${welcome(new Date().getHours())} ${this.introduction()}${claude}`), 500);
    if (this.preferences.micOnStart) setTimeout(() => this.startMicrophone(), 1200);
  }
}
