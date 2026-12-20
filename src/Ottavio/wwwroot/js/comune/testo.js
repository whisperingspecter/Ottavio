// Funzioni sui testi, senza pagina né rete: si provano da sole nei test.

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

/** Minuscole, senza accenti né punteggiatura: la forma su cui si confrontano frasi e titoli. */
export const normalizza = testo => String(testo).toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

export const parole = testo => normalizza(testo).split(' ').filter(p => p.length > 1);

export const perHtml = testo => String(testo).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

export const aCaso = elenco => elenco[Math.floor(Math.random() * elenco.length)];

export const saluto = ora => ora < 13 ? 'Buongiorno' : ora < 18 ? 'Buon pomeriggio' : 'Buonasera';

export const benvenuto = ora => ora < 5 ? 'Lavoriamo fino a tardi, signore?' : ora < 18 ? `${saluto(ora)}, signore.` : 'Bentornato, signore.';

/** Trasforma un testo scritto in uno da leggere ad alta voce: date, sigle, simboli e percorsi. */
export function perVoce(testo) {
  return String(testo)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'il link')
    .replace(/[A-Za-z]:\\[^\s,;]*/g, percorso => percorso.split('\\').filter(Boolean).pop())
    .replace(/(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/g, (_, anno, mese, giorno, ora, minuti) =>
      `${+giorno} ${MESI[mese - 1] || mese} ${anno}${ora ? ` alle ${+ora}:${minuti}` : ''}`)
    .replace(/\bes\.\s/gi, 'per esempio ').replace(/\becc\./gi, 'eccetera').replace(/\bn\.\s?(\d)/g, 'numero $1')
    .replace(/(\d)\s?GB\b/g, '$1 giga').replace(/(\d)\s?MB\b/g, '$1 mega').replace(/(\d)\s?TB\b/g, '$1 tera').replace(/(\d)\s?mm\b/g, '$1 millimetri')
    .replace(/(\d)\s?%/g, '$1 per cento').replace(/&/g, ' e ')
    .replace(/→|->|⇒/g, ', ').replace(/≥/g, 'almeno ').replace(/≤/g, 'al massimo ').replace(/±/g, 'più o meno ')
    .replace(/\bCPU\b/g, 'ci pi u').replace(/\bPC\b/g, 'pi ci').replace(/\bPDF\b/g, 'pi di effe').replace(/\bUSB\b/g, 'u esse bi')
    .replace(/[*_#`>|~=]/g, ' ').replace(/\p{Extended_Pictographic}/gu, '').replace(/[·•/\\]/g, ', ')
    .replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
}

/** Divide in frasi di lunghezza adatta alla sintesi: pause naturali e nessun blocco sui testi lunghi. */
export function frasi(testo) {
  const MINIMO = 45, MASSIMO = 220, TAGLIO = 200;
  const pezzi = [];
  let corrente = '';
  const chiudi = () => { if (corrente.trim()) pezzi.push(corrente.trim()); corrente = ''; };
  for (let frase of testo.split(/(?<=[.!?;:])\s+/)) {
    while (frase.length > MASSIMO) {
      const virgola = frase.lastIndexOf(',', TAGLIO);
      const taglio = virgola > 60 ? virgola + 1 : TAGLIO;
      corrente += ' ' + frase.slice(0, taglio);
      chiudi();
      frase = frase.slice(taglio);
    }
    corrente = corrente ? `${corrente} ${frase}` : frase;
    if (corrente.length > MINIMO) chiudi();
  }
  chiudi();
  return pezzi;
}
