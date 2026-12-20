// The microphone: Edge's speech recognition, restarted automatically for as long as listening is on.
import {audioContext} from './sounds.js';

const END_OF_PHRASE_MS = 800;   // after this much silence a phrase counts as finished, without waiting for the browser

export class SpeechListener {
  enabled = false;
  active = false;
  #recognizer = null;
  #delivered = new Set();
  #silence = 0;
  #errors = 0;
  #stream = null;
  #analyser = null;
  #bands = null;

  static get supported() { return 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window; }

  /** handlers: partial(text), phrase(text), change(), denied(), offline(). */
  constructor(handlers) { this.handlers = handlers; }

  start() {
    this.enabled = true;
    this.#recognizer ??= this.#create();
    this.#begin();
    this.#measureVolume();
  }

  stop() {
    this.enabled = false;
    clearTimeout(this.#silence);
    this.#recognizer?.stop();
    this.#stream?.getTracks().forEach(t => t.stop());
    this.#stream = this.#analyser = null;
    this.handlers.change();
  }

  /** Volume per frequency band, 0 to 255; null when not available. */
  bands() {
    if (!this.#analyser) return null;
    this.#analyser.getByteFrequencyData(this.#bands);
    return this.#bands;
  }

  #begin() { try { this.#recognizer.start(); } catch { /* already running */ } }

  #create() {
    const r = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
    r.lang = 'it-IT';
    r.continuous = r.interimResults = true;
    r.onstart = () => { this.active = true; this.#delivered.clear(); this.handlers.change(); };
    r.onresult = event => {
      this.#errors = 0;
      for (let i = event.resultIndex; i < event.results.length; i++) this.#onResult(i, event.results[i]);
    };
    r.onerror = ({error}) => {
      if (error === 'not-allowed' || error === 'service-not-allowed') { this.enabled = false; this.handlers.denied(); }
      else if (error === 'network' && ++this.#errors === 3) this.handlers.offline();
    };
    r.onend = () => {
      this.active = false;
      this.handlers.change();
      if (this.enabled) setTimeout(() => this.enabled && this.#begin(), Math.min(8000, 120 + this.#errors * 1000));
    };
    return r;
  }

  #onResult(index, result) {
    const text = result[0].transcript.trim();
    if (!text) return;
    clearTimeout(this.#silence);
    const deliver = () => {
      if (this.#delivered.has(index)) return;
      this.#delivered.add(index);
      this.handlers.phrase(text);
    };
    if (result.isFinal) return deliver();
    this.handlers.partial(text);
    this.#silence = setTimeout(deliver, END_OF_PHRASE_MS);
  }

  async #measureVolume() {
    if (this.#stream) return;
    try {
      this.#stream = await navigator.mediaDevices.getUserMedia({audio: true});
      this.#analyser = audioContext().createAnalyser();
      this.#analyser.fftSize = 128;
      this.#bands = new Uint8Array(this.#analyser.frequencyBinCount);
      audioContext().createMediaStreamSource(this.#stream).connect(this.#analyser);
    } catch { this.#stream = null; }   // only the animations need it
  }
}
