// Tutto quello che le due pagine hanno in comune: ascoltare, parlare, chiedere a Claude, impostazioni e avvio.
// Ogni pagina eredita da qui e aggiunge il suo mestiere.
import {aCaso, benvenuto, normalizza, perHtml, saluto} from './testo.js';
import {togliSegni} from './lingue.js';
import {Frasario, separaComandi} from './frasario.js';
import {eco, leggiChiamata} from './chiamata.js';
import {Ascolto} from './ascolto.js';
import {Parlato} from './parlato.js';
import {Server} from './server.js';
import {bip} from './suoni.js';
import {$, digita, preferenze} from './pagina.js';

const BASTA = /\b(basta|stop|zitto|silenzio|fermo|fermati)\b/;
const NON_COLLEGATO = 'Non risulto collegato al suo account Claude, signore. Trova le istruzioni nelle impostazioni, l\'ingranaggio in basso a destra.';
const ATTESA = ['Un istante, signore.', 'Verifico subito.', 'Me ne occupo.'];
const ANCORA = ['Ancora un momento, signore.', 'Quasi terminato.', 'Ci sto lavorando, signore.'];

export class Assistente {
  claude = {claude: false, collegato: false, programmi: []};
  avviato = false;
  pensa = false;
  lavora = false;
  #richiesta = null;
  #sottotitoli = 0;
  #scollegatoDa = 0;

  constructor(ambito, predefinite = {}) {
    const comeApp = new URLSearchParams(location.search).has('app');
    this.ambito = ambito;
    this.comeApp = comeApp;
    this.preferenze = preferenze(ambito, {voce: '', velocita: 1, parla: true, soloColNome: true, microfono: comeApp, modello: 'sonnet', ...predefinite});
    this.server = new Server(ambito);
    this.parlato = new Parlato(this.server, this.preferenze, {continua: () => this.occupato, suCambio: () => this.aggiornaModo()});
    this.ascolto = new Ascolto({
      parziale: testo => this.#sentoParziale(testo),
      frase: testo => this.#sento(testo),
      cambio: () => this.#mostraMicrofono(),
      negato: () => this.di('Non ho il permesso di usare il microfono, signore. Può concederlo dal lucchetto nella barra degli indirizzi.'),
      senzaRete: () => this.sottotitolo('Riconoscimento vocale senza rete: riprovo da solo…', 'bozza'),
    });
  }

  // ---- da completare nelle pagine ----

  /** Vero se la frase senza altre indicazioni spetta a questa pagina. */
  spettaAMe() { return true; }
  /** Prova i comandi propri della pagina; vero se ne ha trovato uno. */
  comando(_frase, _grezza) { return false; }
  /** Vero se la pagina aspetta una risposta precisa, quindi ascolta anche senza nome. */
  get aspetta() { return false; }
  aggiornaModo() {}
  messaggio(_chi, _testo) {}
  comandoDiClaude(_nome, _valore) {}
  strumento(_uso) {}
  esitoStrumento(_esito) {}
  interrotto() {}
  statoLetto(_stato) {}
  async prepara() {}
  presentazione() { return ''; }

  // ---- parlare ----

  get occupato() { return !!this.#richiesta; }

  di(testo) {
    const pulito = togliSegni(testo);
    this.parlato.zitto();
    this.sottotitolo(pulito, 'ottavio');
    this.messaggio('ottavio', pulito);
    setTimeout(() => this.parlato.accoda(testo), 60);   // subito dopo un annullamento Edge perde la prima frase
  }

  /** chi: 'tu', 'ottavio' o 'bozza' (frase ancora in ascolto). */
  sottotitolo(testo, chi, subito = chi === 'bozza') {
    const riquadro = $('#sottotitoli'), scritta = document.createElement('span');
    clearTimeout(this.#sottotitoli);
    scritta.className = chi;
    riquadro.style.opacity = 1;
    riquadro.replaceChildren(scritta);
    if (subito) scritta.textContent = testo; else digita(scritta, testo, chi === 'tu' ? 8 : 22);
    if (chi !== 'bozza') this.#sottotitoli = setTimeout(() => { riquadro.style.opacity = 0; }, Math.max(4000, testo.length * 75));
  }

  // ---- ascoltare ----

  accendiMicrofono() {
    if (!Ascolto.disponibile) return this.di('Il riconoscimento vocale non è disponibile in questo browser, signore. Le consiglio Microsoft Edge.');
    this.ascolto.accendi();
    bip(980, .08);
  }

  spegniMicrofono() { this.ascolto.spegni(); bip(420, .08); }

  cambiaMicrofono() {
    if (this.ascolto.acceso) { this.spegniMicrofono(); return this.di('Microfono disattivato.'); }
    this.accendiMicrofono();
    if (this.ascolto.acceso) this.di(this.preferenze.soloColNome ? 'In ascolto, signore. Mi chiami per nome.' : 'In ascolto, signore.');
  }

  get #staParlando() { return this.parlato.parla || performance.now() - this.parlato.finito < 500; }

  #sentoParziale(testo) {
    if (this.#staParlando) {
      if (eco(testo, this.parlato.detto)) return;
      const basta = BASTA.test(normalizza(testo));
      if (basta || leggiChiamata(testo).chiamato) this.parlato.zitto();   // lo si può interrompere mentre parla
      if (basta) this.interrompi();
    }
    this.sottotitolo(testo + '…', 'bozza');
  }

  #sento(testo) {
    if (this.#staParlando && eco(testo, this.parlato.detto)) return;
    const {chiamato, per, resto} = leggiChiamata(testo);
    const seguito = performance.now() < this.parlato.seguitoFino || this.occupato || this.aspetta;
    const perAltri = per ? per !== this.ambito : chiamato && !seguito && !this.spettaAMe();
    if (perAltri || (this.preferenze.soloColNome && !chiamato && !seguito)) return this.sottotitolo(testo, 'bozza');
    if (this.parlato.parla) this.parlato.zitto();
    bip(1100, .04, .02);
    if (resto) return this.esegui(resto);
    this.parlato.seguitoFino = performance.now() + 9000;
    this.di(aCaso(['Sì, signore?', 'Mi dica.', 'Al suo servizio.', 'Sono qui, signore.']));
  }

  // ---- eseguire ----

  esegui(grezza) {
    grezza = grezza.trim();
    const frase = normalizza(grezza).replace(/\b(per favore|perfavore)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!frase) return;
    this.ultima = frase;
    this.sottotitolo(grezza, 'tu');
    this.messaggio('tu', grezza);
    if (!this.comando(frase, grezza) && !this.#comandoComune(frase)) this.chiedi(grezza);
  }

  #comandoComune(frase) {
    const ora = new Date();
    const comandi = [
      [/^(stop|basta|annulla|fermati|ferma tutto|lascia stare|silenzio|zitto|taci)$/, () => { const lavorava = this.occupato; this.interrompi(); this.parlato.zitto(); if (lavorava) this.di('Interrotto, signore.'); }],
      [/^(nuova conversazione|ricominciamo|ricomincia|dimentica (tutto|la conversazione))/, () => this.nuovaConversazione()],
      [/(smetti|smettila) di ascoltare|spegni (il )?microfono|^non ascoltare/, () => { this.spegniMicrofono(); this.di('Microfono disattivato. Prema V quando avrà bisogno di me.'); }],
      [/^(aiuto|comandi|cosa (sai|puoi) fare)$/, () => { $('#aiuto').classList.add('aperto'); this.di('Ecco alcuni esempi, signore. Per tutto il resto me lo chieda pure a parole.'); }],
      [/^(che ore sono|che ora e)$/, () => this.di(`Sono le ${ora.toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'})}, signore.`)],
      [/^(che giorno e( oggi)?|quanti ne abbiamo( oggi)?)$/, () => this.di(`Oggi è ${ora.toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'})}.`)],
      [/^(ciao|buongiorno|buonasera|buon pomeriggio|salve)$/, () => this.di(`${saluto(ora.getHours())}, signore. Cosa posso fare per lei?`)],
      [/^(chi sei|come ti chiami|presentati)$/, () => this.di('Ottavio, signore. Dietro le quinte sono Claude, l\'assistente di Anthropic.')],
      [/^(grazie|grazie mille|ottimo lavoro|bravo|ben fatto)$/, () => this.di(aCaso(['Dovere, signore.', 'È un piacere.', 'Sempre a disposizione.']))],
    ];
    const trovato = comandi.find(([modello]) => modello.test(frase));
    trovato?.[1]();
    return !!trovato;
  }

  nuovaConversazione() {
    this.interrompi();
    this.server.avvisa('nuova');
    this.di('Memoria della conversazione azzerata. Ricominciamo, signore.');
  }

  interrompi() {
    if (!this.#richiesta) return;
    this.#richiesta.abort();
    this.#richiesta = null;
    this.server.avvisa('stop');
    this.#riposa();
  }

  #riposa() {
    this.pensa = this.lavora = false;
    this.interrotto();
    this.aggiornaModo();
  }

  async chiedi(testo) {
    if (!this.claude.collegato && !(await this.leggiStato(true))) return this.di(NON_COLLEGATO);
    this.#richiesta?.abort();   // la domanda nuova prende il posto di quella in corso, anche sul server
    this.parlato.zitto();
    const richiesta = this.#richiesta = new AbortController(), frasario = new Frasario();
    let risposta = '', iniziata = false;
    this.pensa = true;
    this.parlato.seguitoFino = 0;
    this.parlato.ultimaFrase = performance.now();
    this.aggiornaModo();
    const riempitivo = setTimeout(() => this.parlato.accoda(aCaso(ATTESA)), 2200);

    const pronuncia = parte => {
      const {testo: frase, comandi} = separaComandi(parte);
      for (const {nome, valore} of comandi) this.comandoDiClaude(nome, valore);
      if (!frase) return;
      this.pensa = this.lavora = false;
      this.parlato.accoda(frase);
      risposta = `${risposta} ${togliSegni(frase)}`.trim();
      this.sottotitolo(risposta.length > 260 ? '…' + risposta.slice(-260) : risposta, 'ottavio', true);
      this.aggiornaModo();
    };
    const gestori = {
      stream_event: ({event}) => {
        if (event.delta?.type === 'text_delta') { iniziata = true; clearTimeout(riempitivo); pronuncia(frasario.aggiungi(event.delta.text)); }
        else if (event.type === 'content_block_stop') pronuncia(frasario.svuota());
      },
      assistant: ({message}) => {
        for (const uso of message.content.filter(c => c.type === 'tool_use')) { this.lavora = true; this.strumento(uso); this.aggiornaModo(); }
      },
      user: ({message}) => {
        if (!Array.isArray(message.content)) return;
        for (const esito of message.content.filter(c => c.type === 'tool_result')) this.esitoStrumento(esito);
        this.lavora = false;
        this.pensa = true;
        this.aggiornaModo();
      },
      result: ({result, is_error: errore}) => {
        if (errore && /not logged in|\/login|invalid api key|authentication/i.test(result)) { this.claude.collegato = false; pronuncia(NON_COLLEGATO); }
        else if (!iniziata) pronuncia(result || 'Qualcosa è andato storto, signore.');
      },
    };

    try {
      for await (const evento of this.server.eventi('chiedi', this.domanda(testo), richiesta.signal)) gestori[evento.type]?.(evento);
      pronuncia(frasario.svuota());
    } catch (errore) {
      if (errore.name !== 'AbortError') pronuncia('Ho perso il collegamento con il server, signore. Sto tentando di ristabilirlo.');
    } finally {
      clearTimeout(riempitivo);
      if (this.#richiesta === richiesta) {
        this.#richiesta = null;
        this.#riposa();
        this.parlato.concludi();
        if (risposta) this.messaggio('ottavio', risposta);
      }
    }
  }

  domanda(testo) { return {testo, modello: this.preferenze.modello}; }

  // ---- collegamento con il server ----

  async leggiStato(ricontrolla = false) {
    try {
      this.claude = await this.server.json('stato' + (ricontrolla ? '?ricontrolla=true' : ''));
      this.statoLetto(this.claude);
      this.#ricollegato();
    } catch {
      this.claude = {...this.claude, collegato: false};
      this.#scollegatoDa ||= performance.now();
    }
    this.#mostraStato();
    return this.claude.collegato;
  }

  #ricollegato() {
    const lungo = this.#scollegatoDa && performance.now() - this.#scollegatoDa > 6000;
    this.#scollegatoDa = 0;
    if (lungo && !this.occupato) this.di('Collegamento ristabilito, signore.');
  }

  #mostraStato() {
    const {claude, collegato} = this.claude;
    $('#stato').textContent = this.#scollegatoDa ? 'Riconnessione in corso…' : collegato ? 'Claude collegato' : 'Claude non collegato';
    $('#stato-claude').innerHTML = this.#scollegatoDa ? '<b>Il server non risponde.</b> Riapra Ottavio dalla sua icona.'
      : !claude ? '<b>Claude Code non trovato</b> su questo PC.'
      : !collegato ? '<b>Claude non collegato.</b> Esegua una volta «Ottavio.exe collega», acceda nel browser e poi prema Ricontrolla.'
      : 'Claude collegato ✓';
  }

  // ---- impostazioni ----

  async #caricaVoci() {
    this.vociRete = await this.parlato.rete.elenco();
    this.#elencaVoci();
  }

  #elencaVoci() {
    const scelta = this.parlato.scegliVoci(this.vociRete ?? []);
    const gruppo = (nome, voci) => voci.length ? `<optgroup label="${perHtml(nome)}">${voci.join('')}</optgroup>` : '';
    const opzione = (valore, nome) => `<option value="${perHtml(valore)}">${perHtml(nome)}</option>`;
    const servizi = Object.entries(Object.groupBy(this.vociRete ?? [], v => v.gruppo)).map(([nome, voci]) => gruppo(nome, voci.map(v => opzione(v.nome, v.etichetta))));
    const breve = v => v.name.replace(/Microsoft |Online \(Natural\)|- .*$/g, '').replace(/\s+/g, ' ').trim() + (/multilingual/i.test(v.name) ? ' · multilingue' : '');
    $('#s-voce').innerHTML = servizi.join('') + gruppo('Voci di Edge', this.parlato.voci.map(v => opzione(v.name, breve(v))));
    $('#s-voce').value = scelta;
  }

  #collegaImpostazioni() {
    const collega = (id, nome, campo = 'value', dopo = () => {}) => {
      const controllo = $(id);
      controllo[campo] = this.preferenze[nome];
      controllo.addEventListener('change', () => {
        this.preferenze[nome] = typeof this.preferenze[nome] === 'number' ? +controllo[campo] : controllo[campo];
        this.preferenze.salva();
        dopo();
      });
    };
    collega('#s-voce', 'voce', 'value', () => { this.#elencaVoci(); this.di('Ecco la mia nuova voce, signore. Prova di pronuncia: {en|Good morning}, {fr|savoir-faire}.'); });
    collega('#s-velocita', 'velocita', 'value', () => this.#elencaVoci());
    collega('#s-parla', 'parla', 'checked', () => this.parlato.zitto());
    collega('#s-nome', 'soloColNome', 'checked', () => this.#mostraMicrofono());
    collega('#s-mic', 'microfono', 'checked');
    collega('#s-modello', 'modello');
    this.collegaPreferenza = collega;
    $('#s-prova').onclick = () => this.di(`${saluto(new Date().getHours())}, signore. Sono Ottavio, al suo servizio. Le parole straniere le leggo da madrelingua: {en|machine learning}, {de|Kindergarten}.`);
    $('#s-ricontrolla').onclick = async () => this.di(await this.leggiStato(true) ? 'Collegamento con Claude attivo, signore.' : 'Il collegamento con Claude non è ancora attivo, signore.');
  }

  #collegaComandi() {
    const domanda = $('#domanda');
    domanda.addEventListener('keydown', evento => {
      evento.stopPropagation();
      if (evento.key === 'Escape') domanda.blur();
      if (evento.key !== 'Enter' || evento.defaultPrevented || !domanda.value.trim()) return;
      const testo = domanda.value;
      domanda.value = '';
      domanda.dispatchEvent(new Event('input'));
      domanda.blur();
      this.esegui(testo);
    });
    for (const [bottone, riquadro] of [['#b-aiuto', '#aiuto'], ['#b-impostazioni', '#impostazioni'], ['#aiuto-chiudi', '#aiuto']]) {
      $(bottone).onclick = () => $(riquadro).classList.toggle('aperto');
    }
    $('#mic').onclick = () => this.cambiaMicrofono();
    $('#aiuto').addEventListener('click', ({target}) => {
      if (!target.matches('.esempio')) return;
      $('#aiuto').classList.remove('aperto');
      this.esegui(target.textContent);
    });
    addEventListener('keydown', evento => {
      if (!this.avviato || evento.ctrlKey || evento.altKey || evento.metaKey || evento.target.matches('input, select')) return;
      if (evento.key === '/') { domanda.focus(); evento.preventDefault(); }
      else if (evento.key === '?') $('#b-aiuto').click();
      else if (evento.key.toLowerCase() === 'v') this.cambiaMicrofono();
      else if (evento.key === 'Escape') { for (const r of document.querySelectorAll('.riquadro')) r.classList.remove('aperto'); this.tasto('escape', evento); }
      else this.tasto(evento.key.toLowerCase(), evento);
    });
  }

  tasto(_tasto, _evento) {}

  #mostraMicrofono() {
    const {acceso} = this.ascolto;
    $('#mic').classList.toggle('acceso', acceso);
    $('#mic-testo').classList.toggle('acceso', acceso);
    $('#mic-testo').textContent = acceso ? `● In ascolto${this.preferenze.soloColNome ? ' · dica «Ottavio…»' : ''}` : '◌ Microfono spento · prema V';
    this.aggiornaModo();
  }

  #orologio() {
    const ora = new Date();
    $('#ora').textContent = ora.toLocaleTimeString('it-IT');
    $('#data').textContent = ora.toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});
  }

  // ---- avvio ----

  async inizia() {
    this.#collegaImpostazioni();
    this.#collegaComandi();
    this.#orologio();
    speechSynthesis.onvoiceschanged = () => this.#elencaVoci();
    setInterval(() => {
      this.#orologio();
      this.parlato.controlla();
      if (this.occupato && this.lavora && !this.parlato.parla && performance.now() - this.parlato.ultimaFrase > 15000) this.parlato.accoda(aCaso(ANCORA));
    }, 1000);
    setInterval(() => this.leggiStato(), 10000);   // tiene pronto Claude e si accorge se il server riparte

    const pronto = Promise.all([this.prepara(), this.leggiStato(), this.#caricaVoci()]);
    for (const riga of this.passiDiAvvio()) {
      const scritta = document.createElement('div');
      $('#avvio-testo').append(scritta);
      digita(scritta, riga.toUpperCase(), 10);
      await new Promise(fatto => setTimeout(fatto, 260));
    }
    await pronto;
    if (this.comeApp) return this.avvia();
    $('#avvio-vai').classList.add('pronto');
    $('#avvio').addEventListener('click', () => this.avvia(), {once: true});
  }

  avvia() {
    if (this.avviato) return;
    this.avviato = true;
    document.body.classList.add('pronta');
    $('#avvio').classList.add('via');
    setTimeout(() => $('#avvio').remove(), 1100);
    bip(520, .25, .04);
    this.alVia();
    const claude = this.claude.collegato ? '' : ' Il collegamento con Claude non è ancora attivo: trova le istruzioni nelle impostazioni.';
    setTimeout(() => this.di(`${benvenuto(new Date().getHours())} ${this.presentazione()}${claude}`), 500);
    if (this.preferenze.microfono) setTimeout(() => this.accendiMicrofono(), 1200);
  }

  alVia() {}
}
