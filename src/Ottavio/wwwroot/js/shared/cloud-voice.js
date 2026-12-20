// ElevenLabs or Azure voices, fetched through the local server. Each sentence is prepared while the
// previous one is still playing, so there are no gaps between them.
import {audioContext} from './sounds.js';

export class CloudVoice {
  voice = '';
  rate = 1;
  #queue = [];
  #playing = false;
  #generation = 0;
  #audio = null;
  #analyser = null;
  #samples = null;

  constructor(api) { this.api = api; }

  get enabled() { return !!this.voice; }
  get busy() { return this.#playing || this.#queue.length > 0; }

  async list() {
    try { return await this.api.json('voices'); } catch { return []; }
  }

  /** handlers: start, end, error. */
  speak(text, handlers) {
    this.#prepare();
    const audio = this.api.request('speak', {text, voice: this.voice}).then(r => r.blob()).catch(() => null);
    this.#queue.push({audio, handlers, generation: this.#generation});
    this.#playNext();
  }

  stop() {
    this.#generation++;
    this.#queue = [];
    this.#playing = false;
    if (this.#audio) { this.#audio.onended = this.#audio.onerror = null; this.#audio.pause(); }
  }

  /** Current loudness, 0 to 1: drives the animations. */
  level() {
    if (!this.#playing || !this.#analyser) return 0;
    this.#analyser.getByteTimeDomainData(this.#samples);
    const sum = this.#samples.reduce((s, c) => s + ((c - 128) / 128) ** 2, 0);
    return Math.min(1, Math.sqrt(sum / this.#samples.length) * 4);
  }

  #prepare() {
    if (this.#audio) return;
    this.#audio = new Audio();
    const context = audioContext();
    this.#analyser = context.createAnalyser();
    this.#analyser.fftSize = 256;
    this.#samples = new Uint8Array(this.#analyser.fftSize);
    context.createMediaElementSource(this.#audio).connect(this.#analyser).connect(context.destination);
  }

  async #playNext() {
    if (this.#playing || !this.#queue.length) return;
    this.#playing = true;
    const {audio, handlers, generation} = this.#queue.shift();
    const blob = await audio;
    if (generation !== this.#generation) return;
    const finish = outcome => {
      if (generation !== this.#generation) return;
      this.#playing = false;
      handlers[outcome]();
      this.#playNext();
    };
    if (!blob) return finish('error');
    const url = URL.createObjectURL(blob), player = this.#audio;
    player.src = url;
    player.playbackRate = this.rate;
    player.onended = player.onerror = () => { URL.revokeObjectURL(url); finish('end'); };
    try {
      await audioContext().resume();
      await player.play();
      handlers.start();
    } catch { finish('error'); }
  }
}
