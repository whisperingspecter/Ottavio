// Ottavio's voice: queues sentences and reads them with the chosen voice.
import {forSpeech, sentences} from './text.js';
import {italianVoices, joinBrokenSentences, mainVoice, splitByLanguage, stripMarks, voiceFor} from './languages.js';
import {CloudVoice} from './cloud-voice.js';

const FOLLOW_UP_MS = 8000;   // for this long after an answer the user can go on without saying the name again
const isPronounceable = text => /[\p{L}\p{N}]/u.test(text);

export class Speaker {
  speaking = false;
  amplitude = 0;
  boost = 0;
  spoken = '';
  lastSentenceAt = 0;
  finishedAt = 0;
  followUpUntil = 0;
  voices = [];
  #voice = null;
  #generation = 0;
  #queued = 0;
  #stalledTicks = 0;

  /** isStreaming(): true while Claude is still writing, so the voice is not done yet. */
  constructor(api, preferences, {isStreaming, onChange}) {
    Object.assign(this, {preferences, isStreaming, onChange});
    this.cloud = new CloudVoice(api);
  }

  /** Refreshes the voice lists and returns the id of the voice in use. */
  chooseVoices(cloudVoices) {
    const chosen = this.preferences.voice;
    this.voices = italianVoices(speechSynthesis.getVoices());
    this.#voice = mainVoice(this.voices, chosen);
    this.cloud.voice = cloudVoices.some(v => v.id === chosen) ? chosen : '';
    this.cloud.rate = this.preferences.rate;
    return this.cloud.voice || this.#voice?.name || '';
  }

  /** Appends text to what is being read. */
  enqueue(text) {
    const clean = forSpeech(stripMarks(text));
    if (!clean) return;
    this.lastSentenceAt = performance.now();
    this.spoken = `${this.spoken} ${clean}`.slice(-800);
    this.boost = 1;
    if (!this.preferences.speak) return;
    for (const sentence of joinBrokenSentences(sentences(text.replace(/\s+/g, ' ').trim()))) {
      if (this.cloud.enabled) this.#speakWithCloud(sentence); else this.#speakWithEdge(sentence);
    }
  }

  silence() {
    this.#generation++;
    this.#queued = 0;
    this.speaking = false;
    this.cloud.stop();
    speechSynthesis.cancel();
    this.onChange();
  }

  /** Claude has finished writing: if nothing is left to read, the answer is over. */
  finish() {
    if (this.#queued) return;
    this.speaking = false;
    this.finishedAt = performance.now();
    this.followUpUntil = this.finishedAt + FOLLOW_UP_MS;
    this.onChange();
  }

  /** Once a second: if Edge's synthesis lost the end of a sentence, wrap it up. */
  watchdog() {
    const stalled = this.speaking && !this.isStreaming() && !this.cloud.busy && !speechSynthesis.speaking && !speechSynthesis.pending;
    this.#stalledTicks = stalled ? this.#stalledTicks + 1 : 0;
    if (this.#stalledTicks > 2) { this.#queued = 0; this.finish(); }
  }

  /** On every frame: smooths the loudness for the animations. */
  animate() {
    this.boost = Math.max(this.boost * .88, this.cloud.level() * 1.6);
    this.amplitude += ((this.speaking ? .45 + this.boost * .6 : 0) - this.amplitude) * .15;
    return this.amplitude;
  }

  #handlers() {
    const generation = this.#generation, current = action => () => { if (generation === this.#generation) action(); };
    this.#queued++;
    return {
      start: current(() => { this.speaking = true; this.onChange(); }),
      end: current(() => {
        this.#queued = Math.max(0, this.#queued - 1);
        if (!this.#queued && !this.isStreaming()) this.finish();
      }),
    };
  }

  #speakWithCloud(sentence) {
    const text = splitByLanguage(sentence).map(p => p.lang === 'it' ? forSpeech(p.text) : `{${p.lang}|${p.text}}`).join(' ').replace(/\s+([,.;:!?])/g, '$1');
    if (!isPronounceable(text)) return;
    const {start, end} = this.#handlers(), generation = this.#generation;
    // if the cloud voice fails, the same sentence falls back to Edge
    this.cloud.speak(text, {start, end, error: () => { if (generation === this.#generation) this.#speakWithEdge(sentence); end(); }});
  }

  #speakWithEdge(sentence) {
    for (const piece of splitByLanguage(sentence)) {
      const text = piece.lang === 'it' ? forSpeech(piece.text) : piece.text.trim();
      if (!isPronounceable(text)) continue;
      const {voice, locale} = voiceFor(piece.lang, this.#voice, speechSynthesis.getVoices());
      const {start, end} = this.#handlers(), utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = locale;
      if (voice) utterance.voice = voice;
      utterance.rate = this.preferences.rate;
      utterance.onstart = start;
      utterance.onboundary = () => { this.boost = 1; };
      utterance.onend = utterance.onerror = end;
      speechSynthesis.speak(utterance);
    }
  }
}
