// La pagina delle note: la mappa, i comandi e gli appunti dettati.
import {Assistente} from '../comune/assistente.js';
import {$} from '../comune/pagina.js';
import {normalizza, perHtml} from '../comune/testo.js';
import {bip} from '../comune/suoni.js';
import {COMANDI, descrivi, nomeDiNota} from './comandi.js';
import {Disegno} from './disegno.js';
import {Grafo} from './grafo.js';
import {indirizzoObsidian, Pannelli} from './pannelli.js';
import {Vista} from './vista.js';

const APRIRE = /\b(apri|aprimi|avvia|lancia|vai|portami|mostrami)\b/;

class PaginaNote extends Assistente {
  aspettaAppunto = false;
  #daConfermare = null;
  #scadenza = 0;
  #visitati = [];
  #partita = 0;

  constructor() { super('note', {permessi: 'lettura'}); }

  get tempo() { return performance.now() / 1000; }
  get aspetta() { return this.aspettaAppunto || !!this.#daConfermare; }

  // ---- mappa ----

  async prepara() {
    this.collegaPreferenza('#s-permessi', 'permessi', 'value', () =>
      this.di(this.preferenze.permessi === 'scrittura' ? 'Da ora posso creare e modificare le note, signore.' : 'Torno in sola lettura, signore.'));
    $('#s-nuova').onclick = () => this.nuovaConversazione();
    this.pannelli = new Pannelli({
      scegli: id => this.scegli(this.grafo.perId.get(id)),
      cambiaSettore: settore => this.cambiaSettore(settore),
    });
    await this.#leggiMappa();
    this.#collegaMappa();
    this.#collegaSuggerimenti();
    this.#avvisaPrimoPiano();
    requestAnimationFrame(() => this.#fotogramma());
  }

  async #leggiMappa() {
    try { this.grafo = new Grafo(await this.server.json('mappa')); }
    catch { this.grafo = new Grafo({vault: '', generata: new Date().toISOString().slice(0, 16), nodi: [], archi: []}); this.mappaMancante = true; }
    this.vista = new Vista(this.grafo);
    if (this.disegno) this.disegno.vista = this.vista; else this.disegno = new Disegno(this.vista);
    this.#visitati = [];
    this.pannelli.riempi(this.grafo);
    this.pannelli.scheda(null);
    this.#segnaBottoni();
  }

  passiDiAvvio() { return ['Lucido l\'argenteria', 'Apro lo schedario delle note', 'Seguo i collegamenti', 'Preparo la voce']; }

  presentazione() {
    if (this.mappaMancante) return 'Non riesco a leggere la cartella delle note: la controlli nel file delle impostazioni.';
    const {note, collegamenti, orfane} = this.grafo;
    return `${note.length} note e ${collegamenti} collegamenti.${orfane.length ? ` ${orfane.length} note sono isolate.` : ''}`;
  }

  alVia() {
    this.#partita = this.tempo;
    this.vista.comparsa(this.tempo);
  }

  #fotogramma() {
    const voce = this.parlato.anima(), entrata = this.avviato ? Math.min(1, (this.tempo - this.#partita) / 1.8) : 0;
    this.vista.passo(this.tempo, !!this.trascina);
    this.disegno.fotogramma(this.tempo, voce);
    this.pannelli.fotogramma(this.tempo, this, 1 - (1 - entrata) ** 3);
    const data = this.vista.dataCronologia;
    if (data !== $('#cronologia-data').textContent) { $('#cronologia-data').textContent = data; this.#segnaBottoni(); }
    requestAnimationFrame(() => this.#fotogramma());
  }

  async aggiornaMappa() {
    this.di('Rileggo le note, signore.');
    this.mappaMancante = false;
    await this.#leggiMappa();
    this.vista.comparsa(this.tempo);
    this.di(this.presentazione());
  }

  scegli(nodo, {torna = false} = {}) {
    const prima = this.vista.scelto;
    if (nodo && prima && prima !== nodo && !torna) this.#visitati.push(prima);
    this.vista.scegli(nodo, this.tempo);
    this.pannelli.scheda(nodo);
    this.pannelli.segnaSettori(this.vista.nascosti);
    this.#segnaBottoni();
    this.aggiornaModo();
    if (nodo) bip(880, .05);
  }

  indietro() {
    const prima = this.#visitati.pop();
    if (!prima) return this.di('Non ci sono note precedenti, signore.');
    this.scegli(prima, {torna: true});
    this.di(`Torno a ${prima.titolo}.`);
  }

  panoramica() { this.scegli(null); this.vista.panoramica(); }
  ruota(si) { this.vista.ruota = si; this.#segnaBottoni(); }

  mostraCartelle(si) {
    this.vista.cartelle = si;
    if (!si && this.vista.scelto?.genere === 'cartella') this.scegli(null);
    this.vista.scalda(.8);
    this.#segnaBottoni();
  }

  mostraTutto() { this.vista.evidenziati = null; this.#nascondi(new Set()); }
  isola(settore) { this.scegli(null); this.#nascondi(new Set(this.grafo.settori.filter(s => s !== settore && s !== 'Radice'))); }

  cambiaSettore(settore, nascondi = !this.vista.nascosti.has(settore)) {
    const nascosti = new Set(this.vista.nascosti);
    if (nascondi) nascosti.add(settore); else nascosti.delete(settore);
    this.#nascondi(nascosti);
  }

  #nascondi(nascosti) {
    this.vista.nascosti = nascosti;
    if (this.vista.scelto && nascosti.has(this.vista.scelto.settore)) this.scegli(null);
    this.vista.scalda();
    this.pannelli.segnaSettori(nascosti);
    this.aggiornaModo();
  }

  cronologia() {
    if (this.vista.cronologiaAttiva) this.vista.fermaCronologia(this.tempo);
    else this.di(`Ecco come sono cresciute le sue note: ${this.vista.avviaCronologia(this.tempo)}, in ordine di creazione.`);
    this.#segnaBottoni();
  }

  #segnaBottoni() {
    $('#b-ruota').classList.toggle('attivo', this.vista.ruota);
    $('#b-cartelle').classList.toggle('attivo', this.vista.cartelle);
    $('#b-cronologia').classList.toggle('attivo', this.vista.cronologiaAttiva);
  }

  aggiornaModo() {
    const {vista} = this;
    if (!vista) return;
    $('#modo').textContent = vista.soloVicini ? 'Solo questa nota' : vista.scelto ? 'Nota scelta' : vista.nascosti.size ? 'Settori filtrati' : 'Panoramica';
  }

  // ---- comandi ----

  comando(frase, grezza) {
    if (this.#daConfermare) {
      if (/^(si|conferma|confermo|procedi|vai|ok|okay|certo|apri)\b/.test(frase)) return this.#rispostaConferma(true);
      if (/^(no|annulla|lascia stare|niente)\b/.test(frase)) return this.#rispostaConferma(false);
    }
    if (this.aspettaAppunto) {
      this.aspettaAppunto = false;
      if (/^(annulla|lascia stare|niente)$/.test(frase)) this.di('Come desidera, signore.'); else this.salvaAppunto(grezza);
      return true;
    }
    for (const [modello, azione] of COMANDI) {
      const corrispondenza = frase.match(modello);
      if (corrispondenza && azione(this, corrispondenza, grezza) !== false) return true;
    }
    return nomeDiNota(this, frase);
  }

  domanda(testo) { return {...super.domanda(testo), scrittura: this.preferenze.permessi === 'scrittura'}; }

  /** Un semplice «Ottavio» spetta alla pagina del PC se è aperta e questa non è davanti. */
  spettaAMe() { return !this.claude.pcAperto || document.hasFocus(); }

  async salvaAppunto(testo) {
    try { await this.server.chiama('appunto', {testo}); this.di('Annotato, signore. Lo trova nella cartella inbox.'); }
    catch { this.di('Temo di non essere riuscito a salvare l\'appunto, signore.'); }
  }

  programma(nome) {
    const cercato = normalizza(nome).replace(/^(il|la|lo|l) /, '');
    return this.claude.programmi?.find(p => cercato === normalizza(p)) ?? null;
  }

  async apri(cosa, messaggio) {
    try { await this.server.chiama('apri', cosa); if (messaggio) this.di(messaggio); }
    catch { this.di('Temo di non esserci riuscito, signore.'); }
  }

  apriInObsidian(nodo) {
    if (nodo.genere === 'cartella') return this.di('Le cartelle si aprono dal pannello di Obsidian, signore.');
    this.di(`Apro ${nodo.titolo} in Obsidian.`);
    location.href = indirizzoObsidian(this.grafo.vault, nodo);
  }

  // ---- comandi scritti da Claude nella risposta ----

  comandoDiClaude(nome, valore) {
    const nodo = this.grafo.perId.get(valore) ?? this.grafo.perId.get(valore + '.md') ?? this.grafo.cerca(valore)?.nodo;
    if (nome === 'mostra' && nodo) this.scegli(nodo);
    else if (nome === 'apri-nota' && nodo && nodo.genere !== 'cartella') { this.scegli(nodo); location.href = indirizzoObsidian(this.grafo.vault, nodo); }
    else if (nome === 'apri-url' && URL.canParse(valore)) this.#chiediConferma(`Apro ${new URL(valore).hostname}?`, {url: valore});
    else if (nome === 'apri-app' && this.programma(valore)) this.#chiediConferma(`Apro ${valore}?`, {app: this.programma(valore)});
    else if (nome === 'cartella') this.#chiediConferma(`Apro la cartella ${valore}?`, {cartella: valore});
  }

  /** Se l'utente ha chiesto di aprire qualcosa si procede; altrimenti, siccome l'idea è di Claude, si chiede. */
  #chiediConferma(domanda, cosa) {
    if (APRIRE.test(this.ultima ?? '')) return this.apri(cosa);
    this.#daConfermare = cosa;
    $('#conferma-testo').textContent = domanda;
    $('#conferma').classList.add('aperto');
    clearTimeout(this.#scadenza);
    this.#scadenza = setTimeout(() => this.#chiudiConferma(), 25000);
  }

  #chiudiConferma() {
    const cosa = this.#daConfermare;
    this.#daConfermare = null;
    clearTimeout(this.#scadenza);
    $('#conferma').classList.remove('aperto');
    return cosa;
  }

  #rispostaConferma(si) {
    const cosa = this.#chiudiConferma();
    if (si) this.apri(cosa, 'Fatto, signore.'); else this.di('Come desidera, signore.');
    return true;
  }

  // ---- mouse, tasti e barra ----

  #collegaMappa() {
    const mappa = $('#mappa'), suggerimento = $('#nome-nodo'), tocchi = new Map();
    let percorso = 0, apertura = 0;
    const distanza = () => { const [a, b] = [...tocchi.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const lascia = evento => { tocchi.delete(evento.pointerId); this.trascina = tocchi.size > 0; apertura = 0; };
    mappa.addEventListener('pointerdown', evento => {
      mappa.setPointerCapture(evento.pointerId);
      tocchi.set(evento.pointerId, {x: evento.clientX, y: evento.clientY});
      this.trascina = true;
      percorso = 0;
    });
    mappa.addEventListener('pointermove', evento => {
      const prima = tocchi.get(evento.pointerId), {clientX: x, clientY: y} = evento;
      if (prima) {
        percorso += Math.abs(x - prima.x) + Math.abs(y - prima.y);
        tocchi.set(evento.pointerId, {x, y});
        if (tocchi.size === 2) { if (apertura) this.vista.avvicina(distanza() / apertura); apertura = distanza(); }
        else this.vista.gira(x - prima.x, y - prima.y);
      }
      const nodo = prima ? null : this.vista.nodoIn(x, y);
      this.vista.sotto = nodo;
      mappa.style.cursor = nodo ? 'pointer' : '';
      suggerimento.hidden = !nodo;
      if (nodo) { suggerimento.textContent = nodo.titolo; suggerimento.style.translate = `${x + 14}px ${y + 12}px`; }
    });
    mappa.addEventListener('pointerup', evento => {
      lascia(evento);
      if (percorso > 6) return;
      const nodo = this.vista.nodoIn(evento.clientX, evento.clientY);
      this.vista.evidenziati = null;
      if (nodo || this.vista.scelto) this.scegli(nodo);
    });
    mappa.addEventListener('pointercancel', lascia);
    mappa.addEventListener('dblclick', evento => { const nodo = this.vista.nodoIn(evento.clientX, evento.clientY); if (nodo) this.apriInObsidian(nodo); });
    mappa.addEventListener('wheel', evento => { this.vista.avvicina(evento.deltaY > 0 ? .9 : 1.1); evento.preventDefault(); }, {passive: false});

    $('#b-ruota').onclick = () => this.ruota(!this.vista.ruota);
    $('#b-cartelle').onclick = () => this.mostraCartelle(!this.vista.cartelle);
    $('#b-cronologia').onclick = () => this.cronologia();
    $('#b-panoramica').onclick = $('#scheda-chiudi').onclick = () => this.panoramica();
    $('#scheda-leggi').onclick = () => this.esegui('leggi');
    $('#cuore').onclick = () => this.cambiaMicrofono();
    $('#conferma-si').onclick = () => this.#rispostaConferma(true);
    $('#conferma-no').onclick = () => this.#rispostaConferma(false);
  }

  tasto(tasto, evento) {
    const azioni = {' ': '#b-ruota', s: '#b-cartelle', t: '#b-cronologia', escape: '#b-panoramica'};
    if (!azioni[tasto]) return;
    evento.preventDefault();
    $(azioni[tasto]).click();
  }

  #collegaSuggerimenti() {
    const domanda = $('#domanda'), riquadro = $('#suggerimenti');
    let trovati = [], indice = -1;
    const mostra = () => {
      riquadro.hidden = !trovati.length;
      riquadro.innerHTML = trovati.map((n, i) => `<button class="voce${i === indice ? ' scelta' : ''}" data-id="${perHtml(n.id)}"><span>${perHtml(n.titolo)}</span><em>${perHtml(n.settore)}</em></button>`).join('');
    };
    const vai = nodo => { domanda.value = ''; domanda.dispatchEvent(new Event('input')); domanda.blur(); this.scegli(nodo); this.di(descrivi(this.grafo, nodo)); };
    domanda.addEventListener('input', () => {
      trovati = this.grafo.suggerisci(domanda.value);
      indice = -1;
      this.vista.evidenziati = trovati.length ? new Set(trovati) : null;
      mostra();
    });
    domanda.addEventListener('keydown', evento => {
      const passo = {ArrowDown: 1, ArrowUp: -1}[evento.key];
      if (passo && trovati.length) { indice = Math.max(-1, Math.min(trovati.length - 1, indice + passo)); mostra(); evento.preventDefault(); }
      else if (evento.key === 'Enter' && trovati[indice]) { evento.preventDefault(); vai(trovati[indice]); }
    }, {capture: true});
    domanda.addEventListener('blur', () => { riquadro.hidden = true; });
    riquadro.addEventListener('mousedown', ({target}) => { const voce = target.closest('[data-id]'); if (voce) vai(this.grafo.perId.get(voce.dataset.id)); });
  }

  /** La pagina del PC deve sapere se questa è davanti, per non rispondere al suo posto. */
  #avvisaPrimoPiano() {
    const avvisa = () => this.server.avvisa('fuoco', {attivo: document.hasFocus()});
    addEventListener('focus', avvisa);
    addEventListener('blur', avvisa);
    setInterval(avvisa, 10000);
    avvisa();
  }
}

new PaginaNote().inizia();
