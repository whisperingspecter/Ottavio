// Pure text helpers: no DOM, no network, so the tests can run them on their own.
// The interface speaks Italian, hence the Italian words in the data.

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

/** Lower case, no accents, no punctuation: the form in which phrases and titles are compared. */
export const normalize = text => String(text).toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

export const words = text => normalize(text).split(' ').filter(w => w.length > 1);

export const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

export const pick = list => list[Math.floor(Math.random() * list.length)];

export const greeting = hour => hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera';

export const welcome = hour => hour < 5 ? 'Lavoriamo fino a tardi, signore?' : hour < 18 ? `${greeting(hour)}, signore.` : 'Bentornato, signore.';

/** Turns written text into text meant to be read aloud: dates, acronyms, symbols and paths. */
export function forSpeech(text) {
  return String(text)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'il link')
    .replace(/[A-Za-z]:\\[^\s,;]*/g, path => path.split('\\').filter(Boolean).pop())
    .replace(/(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/g, (_, year, month, day, hour, minute) =>
      `${+day} ${MONTHS[month - 1] || month} ${year}${hour ? ` alle ${+hour}:${minute}` : ''}`)
    .replace(/\bes\.\s/gi, 'per esempio ').replace(/\becc\./gi, 'eccetera').replace(/\bn\.\s?(\d)/g, 'numero $1')
    .replace(/(\d)\s?GB\b/g, '$1 giga').replace(/(\d)\s?MB\b/g, '$1 mega').replace(/(\d)\s?TB\b/g, '$1 tera').replace(/(\d)\s?mm\b/g, '$1 millimetri')
    .replace(/(\d)\s?%/g, '$1 per cento').replace(/&/g, ' e ')
    .replace(/→|->|⇒/g, ', ').replace(/≥/g, 'almeno ').replace(/≤/g, 'al massimo ').replace(/±/g, 'più o meno ')
    .replace(/\bCPU\b/g, 'ci pi u').replace(/\bPC\b/g, 'pi ci').replace(/\bPDF\b/g, 'pi di effe').replace(/\bUSB\b/g, 'u esse bi')
    .replace(/[*_#`>|~=]/g, ' ').replace(/\p{Extended_Pictographic}/gu, '').replace(/[·•/\\]/g, ', ')
    .replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
}

/** Splits text into chunks that suit speech synthesis: natural pauses, and no stalls on long texts. */
export function sentences(text) {
  const MIN = 45, MAX = 220, CUT_AT = 200, MIN_COMMA = 60;
  const chunks = [];
  let current = '';
  const flush = () => { if (current.trim()) chunks.push(current.trim()); current = ''; };
  for (let sentence of text.split(/(?<=[.!?;:])\s+/)) {
    while (sentence.length > MAX) {
      const comma = sentence.lastIndexOf(',', CUT_AT);
      const cut = comma > MIN_COMMA ? comma + 1 : CUT_AT;
      current += ' ' + sentence.slice(0, cut);
      flush();
      sentence = sentence.slice(cut);
    }
    current = current ? `${current} ${sentence}` : sentence;
    if (current.length > MIN) flush();
  }
  flush();
  return chunks;
}
