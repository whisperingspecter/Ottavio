// Il microfono: riconoscimento vocale di Edge, che riparte da solo finché l'ascolto è acceso.
import {contestoAudio} from './suoni.js';

const FINE_FRASE = 800;   // dopo questo silenzio la frase vale come finita, senza aspettare il browser

export class Ascolto {
  acceso = false;
  attivo = false;
  #riconoscitore = null;
  #sentite = new Set();
  #silenzio = 0;
  #errori = 0;
  #flusso = null;
  #analisi = null;
  #bande = null;

  static get disponibile() { return 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window; }

  /** gestori: parziale(testo), frase(testo), cambio(), negato(), senzaRete(). */
  constructor(gestori) { this.gestori = gestori; }

  accendi() {
    this.acceso = true;
    this.#riconoscitore ??= this.#crea();
    this.#avvia();
    this.#misuraVolume();
  }

  spegni() {
    this.acceso = false;
    clearTimeout(this.#silenzio);
    this.#riconoscitore?.stop();
    this.#flusso?.getTracks().forEach(t => t.stop());
    this.#flusso = this.#analisi = null;
    this.gestori.cambio();
  }

  /** Volume per banda di frequenza, da 0 a 1; null se non disponibile. */
  bande() {
    if (!this.#analisi) return null;
    this.#analisi.getByteFrequencyData(this.#bande);
    return this.#bande;
  }

  #avvia() { try { this.#riconoscitore.start(); } catch { /* era già partito */ } }

  #crea() {
    const r = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
    r.lang = 'it-IT';
    r.continuous = r.interimResults = true;
    r.onstart = () => { this.attivo = true; this.#sentite.clear(); this.gestori.cambio(); };
    r.onresult = evento => {
      this.#errori = 0;
      for (let i = evento.resultIndex; i < evento.results.length; i++) this.#risultato(i, evento.results[i]);
    };
    r.onerror = ({error}) => {
      if (error === 'not-allowed' || error === 'service-not-allowed') { this.acceso = false; this.gestori.negato(); }
      else if (error === 'network' && ++this.#errori === 3) this.gestori.senzaRete();
    };
    r.onend = () => {
      this.attivo = false;
      this.gestori.cambio();
      if (this.acceso) setTimeout(() => this.acceso && this.#avvia(), Math.min(8000, 120 + this.#errori * 1000));
    };
    return r;
  }

  #risultato(indice, risultato) {
    const testo = risultato[0].transcript.trim();
    if (!testo) return;
    clearTimeout(this.#silenzio);
    const completa = () => {
      if (this.#sentite.has(indice)) return;
      this.#sentite.add(indice);
      this.gestori.frase(testo);
    };
    if (risultato.isFinal) return completa();
    this.gestori.parziale(testo);
    this.#silenzio = setTimeout(completa, FINE_FRASE);
  }

  async #misuraVolume() {
    if (this.#flusso) return;
    try {
      this.#flusso = await navigator.mediaDevices.getUserMedia({audio: true});
      this.#analisi = contestoAudio().createAnalyser();
      this.#analisi.fftSize = 128;
      this.#bande = new Uint8Array(this.#analisi.frequencyBinCount);
      contestoAudio().createMediaStreamSource(this.#flusso).connect(this.#analisi);
    } catch { this.#flusso = null; }   // serve solo alle animazioni
  }
}
