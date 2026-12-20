// Capisce se una frase è rivolta a Ottavio e a quale delle due pagine.
import {normalizza, parole} from './testo.js';

const NOME = '(?:ehi |hey |ok |ciao |senti )?(?:ottavio|octavio|ottavia)';
const CHIAMATA = new RegExp(`^${NOME}\\b(?: (?:(pc|pi ci|computer|del pc|del computer)|(delle note|della mappa))\\b)?`);
const CHIAMATA_SCRITTA = new RegExp(`^\\s*${NOME.replaceAll(' ', '[\\s,]+')}(?:\\s+(?:del\\s+)?(?:pc|pi ci|computer)\\b|\\s+(?:delle note|della mappa)\\b)?[\\s,.!?:]*`, 'i');

/** {chiamato, per: 'pc' | 'note' | null, resto}: resto è la frase senza il nome. */
export function leggiChiamata(frase) {
  const m = normalizza(frase).match(CHIAMATA);
  if (!m) return {chiamato: false, per: null, resto: frase.trim()};
  return {chiamato: true, per: m[1] ? 'pc' : m[2] ? 'note' : null, resto: frase.replace(CHIAMATA_SCRITTA, '').trim()};
}

/** Se il microfono sente quasi solo parole appena dette da Ottavio, è la sua voce che esce dalle casse. */
export function eco(frase, detto) {
  const sentite = parole(frase);
  if (!sentite.length) return true;
  const dette = new Set(parole(detto));
  return sentite.filter(p => dette.has(p)).length / sentite.length >= .6;
}
