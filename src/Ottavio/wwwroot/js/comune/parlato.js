// La voce di Ottavio: mette in fila le frasi e le legge con la voce scelta.
import {frasi, perVoce} from './testo.js';
import {perLingua, togliSegni, unisciSpezzate, vocePer, vociItaliane, vocePrincipale} from './lingue.js';
import {VoceRete} from './voce-rete.js';

const DOPO_LA_RISPOSTA = 8000;   // per questo tempo si può continuare senza ripetere il nome
const siLegge = testo => /[\p{L}\p{N}]/u.test(testo);

export class Parlato {
  parla = false;
  ampiezza = 0;
  spinta = 0;
  detto = '';
  ultimaFrase = 0;
  finito = 0;
  seguitoFino = 0;
  voci = [];
  #voce = null;
  #turno = 0;
  #inCoda = 0;
  #ferma = 0;

  /** continua(): vero se Claude sta ancora scrivendo, quindi la voce non ha finito. */
  constructor(server, preferenze, {continua, suCambio}) {
    Object.assign(this, {preferenze, continua, suCambio});
    this.rete = new VoceRete(server);
  }

  scegliVoci(dellaRete) {
    const scelta = this.preferenze.voce;
    this.voci = vociItaliane(speechSynthesis.getVoices());
    this.#voce = vocePrincipale(this.voci, scelta);
    this.rete.voce = dellaRete.some(v => v.nome === scelta) ? scelta : '';
    this.rete.velocita = this.preferenze.velocita;
    return this.rete.voce || this.#voce?.name || '';
  }

  /** Aggiunge un testo a quello che sta leggendo. */
  accoda(testo) {
    const pulito = perVoce(togliSegni(testo));
    if (!pulito) return;
    this.ultimaFrase = performance.now();
    this.detto = `${this.detto} ${pulito}`.slice(-800);
    this.spinta = 1;
    if (!this.preferenze.parla) return;
    for (const frase of unisciSpezzate(frasi(testo.replace(/\s+/g, ' ').trim()))) {
      if (this.rete.attiva) this.#conRete(frase); else this.#conEdge(frase);
    }
  }

  zitto() {
    this.#turno++;
    this.#inCoda = 0;
    this.parla = false;
    this.rete.ferma();
    speechSynthesis.cancel();
    this.suCambio();
  }

  /** Claude ha finito di scrivere: se non c'è altro da leggere, la risposta è conclusa. */
  concludi() {
    if (this.#inCoda) return;
    this.parla = false;
    this.finito = performance.now();
    this.seguitoFino = this.finito + DOPO_LA_RISPOSTA;
    this.suCambio();
  }

  /** Una volta al secondo: se la sintesi di Edge si è persa la fine di una frase, la conclude. */
  controlla() {
    const bloccata = this.parla && !this.continua() && !this.rete.occupata && !speechSynthesis.speaking && !speechSynthesis.pending;
    this.#ferma = bloccata ? this.#ferma + 1 : 0;
    if (this.#ferma > 2) { this.#inCoda = 0; this.concludi(); }
  }

  /** A ogni fotogramma: ammorbidisce il volume per le animazioni. */
  anima() {
    this.spinta = Math.max(this.spinta * .88, this.rete.livello() * 1.6);
    this.ampiezza += ((this.parla ? .45 + this.spinta * .6 : 0) - this.ampiezza) * .15;
    return this.ampiezza;
  }

  #gestori() {
    const turno = this.#turno, mio = azione => () => { if (turno === this.#turno) azione(); };
    this.#inCoda++;
    return {
      inizio: mio(() => { this.parla = true; this.suCambio(); }),
      fine: mio(() => {
        this.#inCoda = Math.max(0, this.#inCoda - 1);
        if (!this.#inCoda && !this.continua()) this.concludi();
      }),
    };
  }

  #conRete(frase) {
    const testo = perLingua(frase).map(p => p.lingua === 'it' ? perVoce(p.testo) : `{${p.lingua}|${p.testo}}`).join(' ').replace(/\s+([,.;:!?])/g, '$1');
    if (!siLegge(testo)) return;
    const {inizio, fine} = this.#gestori(), turno = this.#turno;
    this.rete.leggi(testo, {inizio, fine, errore: () => { if (turno === this.#turno) this.#conEdge(frase); fine(); }});
  }

  #conEdge(frase) {
    for (const pezzo of perLingua(frase)) {
      const testo = pezzo.lingua === 'it' ? perVoce(pezzo.testo) : pezzo.testo.trim();
      if (!siLegge(testo)) continue;
      const {voce, codice} = vocePer(pezzo.lingua, this.#voce, speechSynthesis.getVoices());
      const {inizio, fine} = this.#gestori(), lettura = new SpeechSynthesisUtterance(testo);
      lettura.lang = codice;
      if (voce) lettura.voice = voce;
      lettura.rate = this.preferenze.velocita;
      lettura.onstart = inizio;
      lettura.onboundary = () => { this.spinta = 1; };
      lettura.onend = lettura.onerror = fine;
      speechSynthesis.speak(lettura);
    }
  }
}
