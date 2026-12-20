// Claude's answer arrives in small fragments: here they are put back together into whole sentences, ready
// to be spoken, and the page commands such as [[OTTAVIO:show|Home]] are taken out.
import {isInsideMark} from './languages.js';

const COMMAND = /\[\[OTTAVIO:([a-z-]+)\|([^\]]*)\]\]/gi;

export function extractCommands(text) {
  const commands = [...text.matchAll(COMMAND)].map(m => ({name: m[1].toLowerCase(), value: m[2].trim()}));
  return {text: text.replace(COMMAND, ' ').trim(), commands};
}

export class SentenceBuffer {
  #pending = '';

  /** Adds a fragment and returns the sentences that are now complete, or an empty string. */
  push(fragment) {
    this.#pending += fragment;
    let cut = 0;
    for (const {index} of this.#pending.matchAll(/[.!?;:](?=\s)|\n/g)) {
      const before = this.#pending.slice(0, index + 1);
      const insideCommand = before.lastIndexOf('[[') > before.lastIndexOf(']]');
      if (!insideCommand && !isInsideMark(before)) cut = index + 1;
    }
    return this.#take(cut);
  }

  /** Whatever is left, even if the sentence is not finished. */
  flush() { return this.#take(this.#pending.length); }

  #take(length) {
    const text = this.#pending.slice(0, length);
    this.#pending = this.#pending.slice(length);
    return text;
  }
}
