// The PC page: shows every action Claude takes on the computer, the conversation and the system status.
import {Assistant} from '../shared/assistant.js';
import {$} from '../shared/page.js';
import {escapeHtml} from '../shared/text.js';
import {stateOf} from '../shared/waveform.js';
import {Dial} from './dial.js';
import {SystemPanel} from './system.js';

const TOOL_LABELS = {PowerShell: 'Eseguo un comando', Bash: 'Eseguo un comando', Read: 'Leggo', Write: 'Scrivo', Edit: 'Modifico', Glob: 'Cerco file', Grep: 'Cerco nei testi', WebSearch: 'Cerco sul web', WebFetch: 'Apro una pagina'};
const MODE_LABELS = {speaking: 'Parlo', working: 'Al lavoro', thinking: 'Sto pensando', listening: 'In ascolto', idle: 'Pronto'};

function append(list, element, max = 40) {
  list.querySelector('.empty')?.remove();
  list.append(element);
  while (list.children.length > max) list.firstChild.remove();
  list.scrollTop = list.scrollHeight;
}

class PcPage extends Assistant {
  #actions = new Map();
  #enteredAt = 0;

  constructor() { super('pc'); }

  async prepare() {
    this.dial = new Dial();
    this.system = new SystemPanel(this.api, text => { if (this.started && !this.busy && !this.speaker.speaking) this.say(text); });
    $('#dial').addEventListener('click', ({clientX, clientY}) => { if (this.dial.contains(clientX, clientY)) this.toggleMicrophone(); });
    $('#b-stop').onclick = () => { this.interrupt(); this.say('Interrotto, signore.'); };
    $('#b-new').onclick = () => this.newConversation();
    requestAnimationFrame(() => this.#frame());
    await this.system.start();
  }

  startupSteps() { return ['Indosso il papillon', 'Controllo lo stato del computer', 'Preparo la voce', 'Al suo servizio']; }

  introduction() {
    const {status} = this.system;
    return status ? `Processore al ${status.cpu}%, memoria al ${status.ram}%${status.battery === null ? '' : `, batteria al ${status.battery}%`}.` : '';
  }

  onStart() { this.#enteredAt = performance.now(); }

  #frame() {
    requestAnimationFrame(() => this.#frame());   // booked first, so one failed frame cannot stop the animation
    const time = performance.now() / 1000, entry = this.started ? 1 - (1 - Math.min(1, (performance.now() - this.#enteredAt) / 1400)) ** 3 : 0;
    this.speaker.animate();
    this.dial.frame(time, this, entry);
    this.system.frame(time, entry);
  }

  /** When the notes page is in front, a plain «Ottavio» is for it. */
  isMine() { return !this.system.notesInFront; }

  updateMode() {
    $('#mode').textContent = MODE_LABELS[stateOf(this)];
    $('#b-stop').hidden = !this.busy && !this.speaker.speaking;
  }

  addMessage(who, text) { append($('#conversation'), Object.assign(document.createElement('div'), {className: 'message ' + who, textContent: text})); }

  onToolUse({id, name, input}) {
    const action = document.createElement('div'), detail = input.command ?? input.file_path ?? input.pattern ?? input.query ?? input.url ?? input.description ?? '';
    action.className = 'action';
    action.innerHTML = `<b>${escapeHtml(TOOL_LABELS[name] ?? name)}</b>${detail ? `<code>${escapeHtml(String(detail).slice(0, 300))}</code>` : ''}`;
    this.#actions.set(id, action);
    append($('#actions'), action);
  }

  onToolResult({tool_use_id: id, is_error: failed, content}) {
    const action = this.#actions.get(id);
    if (!action) return;
    this.#actions.delete(id);
    action.classList.add(failed ? 'failed' : 'ok');
    if (!failed) return;
    const text = typeof content === 'string' ? content : (content ?? []).map(c => c.text ?? '').join(' ');
    const reason = /permission|denied|not allowed|blocked/i.test(text) ? 'Bloccato dal controllo di sicurezza' : text.slice(0, 120);
    action.append(Object.assign(document.createElement('small'), {textContent: reason}));
  }

  onInterrupted() {
    for (const action of this.#actions.values()) action.classList.add('failed');
    this.#actions.clear();
  }

  onKey(key) { if (key === 'escape' && !$('#b-stop').hidden) $('#b-stop').click(); }
}

new PcPage().boot();
