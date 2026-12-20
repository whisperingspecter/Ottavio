// Tells whether a phrase is addressed to Ottavio, and to which of the two pages.
import {normalize, words} from './text.js';

const NAME = '(?:ehi |hey |ok |ciao |senti )?(?:ottavio|octavio|ottavia)';
const SPOKEN = new RegExp(`^${NAME}\\b(?: (?:(pc|pi ci|computer|del pc|del computer)|(delle note|della mappa))\\b)?`);
const WRITTEN = new RegExp(`^\\s*${NAME.replaceAll(' ', '[\\s,]+')}(?:\\s+(?:del\\s+)?(?:pc|pi ci|computer)\\b|\\s+(?:delle note|della mappa)\\b)?[\\s,.!?:]*`, 'i');

/** {called, target: 'pc' | 'notes' | null, rest}: rest is the phrase without the name. */
export function parseWakeWord(phrase) {
  const m = normalize(phrase).match(SPOKEN);
  if (!m) return {called: false, target: null, rest: phrase.trim()};
  return {called: true, target: m[1] ? 'pc' : m[2] ? 'notes' : null, rest: phrase.replace(WRITTEN, '').trim()};
}

/** If the microphone hears almost only words Ottavio has just said, it is his own voice coming from the speakers. */
export function isEcho(phrase, spoken) {
  const heard = words(phrase);
  if (!heard.length) return true;
  const said = new Set(words(spoken));
  return heard.filter(w => said.has(w)).length / heard.length >= .6;
}
