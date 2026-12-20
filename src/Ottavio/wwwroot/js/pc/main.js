// La pagina del PC: mostra ogni azione che Claude esegue sul computer, la conversazione e lo stato del sistema.
import {Assistente} from '../comune/assistente.js';
import {$} from '../comune/pagina.js';
import {perHtml} from '../comune/testo.js';
import {statoDi} from '../comune/onda.js';
import {Quadrante} from './quadrante.js';
import {Sistema} from './sistema.js';

const STRUMENTI = {PowerShell: 'Eseguo un comando', Bash: 'Eseguo un comando', Read: 'Leggo', Write: 'Scrivo', Edit: 'Modifico', Glob: 'Cerco file', Grep: 'Cerco nei testi', WebSearch: 'Cerco sul web', WebFetch: 'Apro una pagina'};
const MODI = {parla: 'Parlo', lavora: 'Al lavoro', pensa: 'Sto pensando', ascolta: 'In ascolto', riposa: 'Pronto'};

function aggiungi(elenco, elemento, massimo = 40) {
  elenco.querySelector('.vuoto')?.remove();
  elenco.append(elemento);
  while (elenco.children.length > massimo) elenco.firstChild.remove();
  elenco.scrollTop = elenco.scrollHeight;
}

class PaginaPc extends Assistente {
  #azioni = new Map();
  #partita = 0;

  constructor() { super('pc'); }

  async prepara() {
    this.quadrante = new Quadrante();
    this.sistema = new Sistema(this.server, testo => { if (this.avviato && !this.occupato && !this.parlato.parla) this.di(testo); });
    $('#quadrante').addEventListener('click', ({clientX, clientY}) => { if (this.quadrante.contiene(clientX, clientY)) this.cambiaMicrofono(); });
    $('#b-stop').onclick = () => { this.interrompi(); this.di('Interrotto, signore.'); };
    $('#b-nuova').onclick = () => this.nuovaConversazione();
    requestAnimationFrame(() => this.#fotogramma());
    await this.sistema.apri();
  }

  passiDiAvvio() { return ['Indosso il papillon', 'Controllo lo stato del computer', 'Preparo la voce', 'Al suo servizio']; }

  presentazione() {
    const {stato} = this.sistema;
    return stato ? `Processore al ${stato.cpu}%, memoria al ${stato.ram}%${stato.batteria === null ? '' : `, batteria al ${stato.batteria}%`}.` : '';
  }

  alVia() { this.#partita = performance.now(); }

  #fotogramma() {
    const tempo = performance.now() / 1000, entrata = this.avviato ? 1 - (1 - Math.min(1, (performance.now() - this.#partita) / 1400)) ** 3 : 0;
    this.parlato.anima();
    this.quadrante.fotogramma(tempo, this, entrata);
    this.sistema.fotogramma(tempo, entrata);
    requestAnimationFrame(() => this.#fotogramma());
  }

  /** Se la pagina delle note è davanti, a un semplice «Ottavio» risponde lei. */
  spettaAMe() { return !this.sistema.noteInPrimoPiano; }

  aggiornaModo() {
    $('#modo').textContent = MODI[statoDi(this)];
    $('#b-stop').hidden = !this.occupato && !this.parlato.parla;
  }

  messaggio(chi, testo) { aggiungi($('#conversazione'), Object.assign(document.createElement('div'), {className: 'messaggio ' + chi, textContent: testo})); }

  strumento({id, name, input}) {
    const azione = document.createElement('div'), cosa = input.command ?? input.file_path ?? input.pattern ?? input.query ?? input.url ?? input.description ?? '';
    azione.className = 'azione';
    azione.innerHTML = `<b>${perHtml(STRUMENTI[name] ?? name)}</b>${cosa ? `<code>${perHtml(String(cosa).slice(0, 300))}</code>` : ''}`;
    this.#azioni.set(id, azione);
    aggiungi($('#azioni'), azione);
  }

  esitoStrumento({tool_use_id: id, is_error: errore, content}) {
    const azione = this.#azioni.get(id);
    if (!azione) return;
    this.#azioni.delete(id);
    azione.classList.add(errore ? 'fallita' : 'riuscita');
    if (!errore) return;
    const testo = typeof content === 'string' ? content : (content ?? []).map(c => c.text ?? '').join(' ');
    const motivo = /permission|denied|not allowed|blocked/i.test(testo) ? 'Bloccato dal controllo di sicurezza' : testo.slice(0, 120);
    azione.append(Object.assign(document.createElement('small'), {textContent: motivo}));
  }

  interrotto() {
    for (const azione of this.#azioni.values()) azione.classList.add('fallita');
    this.#azioni.clear();
  }

  tasto(tasto) { if (tasto === 'escape' && !$('#b-stop').hidden) $('#b-stop').click(); }
}

new PaginaPc().inizia();
