// Foreign words. Claude marks them like this: {en|machine learning}. Here the text is split by language
// and each piece gets a native voice of the same gender as the main one.

const MARKED = /\{([a-z]{2})\|([^{}]*)\}/gi;
const OPENING = /\{[a-z]{2}\|/gi;
const LOCALES = {en: 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', pt: 'pt-PT', ja: 'ja-JP', zh: 'zh-CN', ru: 'ru-RU', nl: 'nl-NL', sv: 'sv-SE', pl: 'pl-PL', ko: 'ko-KR', ar: 'ar-SA', el: 'el-GR'};
const MALE = /diego|giuseppe|benigno|calimero|cataldo|gianni|lisandro|rinaldo|andrew|brian|ryan|guy|christopher|eric|roger|steffan|thomas|oliver|noah|william|conrad|killian|florian|henri|remy|alvaro|jorge|antonio|duarte|keita|yunxi|george|david|mark|james|liam|stefan/i;

/** From the voice that best suits a butler downwards. */
const PREFERRED = [/giuseppe.*multilingual/i, /diego.*natural/i, /giuseppe.*natural/i, /(benigno|calimero|cataldo|gianni|lisandro|rinaldo).*natural/i,
  /(andrew|brian).*multilingual/i, /multilingual/i, /natural/i, /online/i, /google/i];

export const stripMarks = text => String(text).replace(MARKED, '$2').replace(OPENING, '').replace(/[{}]/g, '');

/** True if a foreign word has been opened but not yet closed. */
export const isInsideMark = text => (text.match(OPENING) || []).length > (text.match(/\}/g) || []).length;

/** Splits "Apro {en|Visual Studio} subito" into {lang, text} pieces. */
export function splitByLanguage(text) {
  const pieces = [];
  let last = 0;
  for (const m of String(text).matchAll(MARKED)) {
    if (m.index > last) pieces.push({lang: 'it', text: text.slice(last, m.index)});
    pieces.push({lang: m[1].toLowerCase(), text: m[2]});
    last = m.index + m[0].length;
  }
  if (last < text.length) pieces.push({lang: 'it', text: text.slice(last)});
  return pieces.map((piece, i) => {
    if (piece.lang !== 'it') return piece;
    const foreign = pieces[i + 1];
    // in "L'{en|feedback}" the article, read on its own, would sound like a spelled-out letter
    const withoutArticle = foreign ? piece.text.replace(/(^|[\s(«"])\p{L}{1,5}['’]\s*$/u, '$1') : piece.text;
    return {lang: 'it', text: stripMarks(withoutArticle)};
  });
}

/** Re-joins sentences that were cut in the middle of a foreign word. */
export function joinBrokenSentences(list) {
  const joined = [];
  for (const sentence of list) {
    if (joined.length && isInsideMark(joined.at(-1))) joined[joined.length - 1] += ' ' + sentence;
    else joined.push(sentence);
  }
  return joined;
}

export const italianVoices = all => {
  const weight = v => (/^it/i.test(v.lang) ? 4 : 0) + (/multilingual/i.test(v.name) ? 2 : 0) + (/natural/i.test(v.name) ? 1 : 0);
  return all.filter(v => /^it/i.test(v.lang) || /multilingual/i.test(v.name)).sort((a, b) => weight(b) - weight(a));
};

export function mainVoice(voices, chosen) {
  const wanted = voices.find(v => v.name === chosen);
  if (wanted) return wanted;
  for (const pattern of PREFERRED) {
    const found = voices.find(v => pattern.test(v.name));
    if (found) return found;
  }
  return voices[0] || null;
}

/** The voice for a foreign language: the main one if it is multilingual, otherwise the best one available. */
export function voiceFor(lang, main, all) {
  if (lang === 'it' || !LOCALES[lang]) return {voice: main, locale: 'it-IT'};
  if (main && /multilingual/i.test(main.name)) return {voice: main, locale: LOCALES[lang]};
  const male = !!main && MALE.test(main.name);
  const locale = v => v.lang.toLowerCase().replace('_', '-');
  const score = v => (/natural/i.test(v.name) ? 4 : 0) + (MALE.test(v.name) === male ? 3 : 0)
    + (locale(v) === LOCALES[lang].toLowerCase() ? 3 : 0) + (/online|google/i.test(v.name) ? 1 : 0);
  const [best] = all.filter(v => locale(v).startsWith(lang)).sort((a, b) => score(b) - score(a));
  return best ? {voice: best, locale: best.lang} : {voice: main, locale: LOCALES[lang]};
}
