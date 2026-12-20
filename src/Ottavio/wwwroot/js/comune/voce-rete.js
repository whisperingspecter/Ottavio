// Voci ElevenLabs o Azure, chieste al server locale. Ogni frase si prepara mentre la precedente
// sta ancora parlando, così tra una e l'altra non ci sono pause.
import {contestoAudio} from './suoni.js';

export class VoceRete {
  voce = '';
  velocita = 1;
  #coda = [];
  #suona = false;
  #turno = 0;
  #audio = null;
  #analisi = null;
  #campioni = null;

  constructor(server) { this.server = server; }

  get attiva() { return !!this.voce; }
  get occupata() { return this.#suona || this.#coda.length > 0; }

  async elenco() {
    try { return await this.server.json('voci'); } catch { return []; }
  }

  /** gestori: inizio, fine, errore. */
  leggi(testo, gestori) {
    this.#prepara();
    const audio = this.server.chiama('voce', {testo, voce: this.voce}).then(r => r.blob()).catch(() => null);
    this.#coda.push({audio, gestori, turno: this.#turno});
    this.#prossima();
  }

  ferma() {
    this.#turno++;
    this.#coda = [];
    this.#suona = false;
    if (this.#audio) { this.#audio.onended = this.#audio.onerror = null; this.#audio.pause(); }
  }

  /** Volume del momento, da 0 a 1: muove le animazioni. */
  livello() {
    if (!this.#suona || !this.#analisi) return 0;
    this.#analisi.getByteTimeDomainData(this.#campioni);
    const somma = this.#campioni.reduce((s, c) => s + ((c - 128) / 128) ** 2, 0);
    return Math.min(1, Math.sqrt(somma / this.#campioni.length) * 4);
  }

  #prepara() {
    if (this.#audio) return;
    this.#audio = new Audio();
    const contesto = contestoAudio();
    this.#analisi = contesto.createAnalyser();
    this.#analisi.fftSize = 256;
    this.#campioni = new Uint8Array(this.#analisi.fftSize);
    contesto.createMediaElementSource(this.#audio).connect(this.#analisi).connect(contesto.destination);
  }

  async #prossima() {
    if (this.#suona || !this.#coda.length) return;
    this.#suona = true;
    const {audio, gestori, turno} = this.#coda.shift();
    const dati = await audio;
    if (turno !== this.#turno) return;
    const concludi = esito => {
      if (turno !== this.#turno) return;
      this.#suona = false;
      gestori[esito]();
      this.#prossima();
    };
    if (!dati) return concludi('errore');
    const indirizzo = URL.createObjectURL(dati), lettore = this.#audio;
    lettore.src = indirizzo;
    lettore.playbackRate = this.velocita;
    lettore.onended = lettore.onerror = () => { URL.revokeObjectURL(indirizzo); concludi('fine'); };
    try {
      await contestoAudio().resume();
      await lettore.play();
      gestori.inizio();
    } catch { concludi('errore'); }
  }
}
