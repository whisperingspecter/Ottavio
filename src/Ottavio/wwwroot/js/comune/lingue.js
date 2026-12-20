// Parole straniere. Claude le segna così: {en|machine learning}. Qui il testo si divide per lingua
// e per ogni pezzo si sceglie una voce madrelingua, dello stesso genere di quella principale.

const SEGNO = /\{([a-z]{2})\|([^{}]*)\}/gi;
const APERTURA = /\{[a-z]{2}\|/gi;
const LINGUE = {en: 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', pt: 'pt-PT', ja: 'ja-JP', zh: 'zh-CN', ru: 'ru-RU', nl: 'nl-NL', sv: 'sv-SE', pl: 'pl-PL', ko: 'ko-KR', ar: 'ar-SA', el: 'el-GR'};
const MASCHILI = /diego|giuseppe|benigno|calimero|cataldo|gianni|lisandro|rinaldo|andrew|brian|ryan|guy|christopher|eric|roger|steffan|thomas|oliver|noah|william|conrad|killian|florian|henri|remy|alvaro|jorge|antonio|duarte|keita|yunxi|george|david|mark|james|liam|stefan/i;

/** Dalla più adatta a un maggiordomo in giù. */
const PREFERITE = [/giuseppe.*multilingual/i, /diego.*natural/i, /giuseppe.*natural/i, /(benigno|calimero|cataldo|gianni|lisandro|rinaldo).*natural/i,
  /(andrew|brian).*multilingual/i, /multilingual/i, /natural/i, /online/i, /google/i];

export const togliSegni = testo => String(testo).replace(SEGNO, '$2').replace(APERTURA, '').replace(/[{}]/g, '');

/** Vero se una parola straniera è cominciata ma non ancora finita. */
export const aMeta = testo => (testo.match(APERTURA) || []).length > (testo.match(/\}/g) || []).length;

/** Divide "Apro {en|Visual Studio} subito" in pezzi {lingua, testo}. */
export function perLingua(testo) {
  const pezzi = [];
  let ultimo = 0;
  for (const m of String(testo).matchAll(SEGNO)) {
    if (m.index > ultimo) pezzi.push({lingua: 'it', testo: testo.slice(ultimo, m.index)});
    pezzi.push({lingua: m[1].toLowerCase(), testo: m[2]});
    ultimo = m.index + m[0].length;
  }
  if (ultimo < testo.length) pezzi.push({lingua: 'it', testo: testo.slice(ultimo)});
  return pezzi.map((pezzo, i) => {
    if (pezzo.lingua !== 'it') return pezzo;
    const straniera = pezzi[i + 1];
    // in "L'{en|feedback}" l'articolo, letto da solo, suonerebbe come una lettera
    const senzaArticolo = straniera ? pezzo.testo.replace(/(^|[\s(«"])\p{L}{1,5}['’]\s*$/u, '$1') : pezzo.testo;
    return {lingua: 'it', testo: togliSegni(senzaArticolo)};
  });
}

/** Rimette insieme le frasi tagliate in mezzo a una parola straniera. */
export function unisciSpezzate(frasi) {
  const unite = [];
  for (const frase of frasi) {
    if (unite.length && aMeta(unite.at(-1))) unite[unite.length - 1] += ' ' + frase;
    else unite.push(frase);
  }
  return unite;
}

export const vociItaliane = tutte => {
  const peso = v => (/^it/i.test(v.lang) ? 4 : 0) + (/multilingual/i.test(v.name) ? 2 : 0) + (/natural/i.test(v.name) ? 1 : 0);
  return tutte.filter(v => /^it/i.test(v.lang) || /multilingual/i.test(v.name)).sort((a, b) => peso(b) - peso(a));
};

export function vocePrincipale(voci, scelta) {
  const voluta = voci.find(v => v.name === scelta);
  if (voluta) return voluta;
  for (const modello of PREFERITE) {
    const trovata = voci.find(v => modello.test(v.name));
    if (trovata) return trovata;
  }
  return voci[0] || null;
}

/** La voce per una lingua straniera: quella principale se è multilingue, altrimenti la migliore disponibile. */
export function vocePer(lingua, principale, tutte) {
  if (lingua === 'it' || !LINGUE[lingua]) return {voce: principale, codice: 'it-IT'};
  if (principale && /multilingual/i.test(principale.name)) return {voce: principale, codice: LINGUE[lingua]};
  const maschile = !!principale && MASCHILI.test(principale.name);
  const codice = v => v.lang.toLowerCase().replace('_', '-');
  const punti = v => (/natural/i.test(v.name) ? 4 : 0) + (MASCHILI.test(v.name) === maschile ? 3 : 0)
    + (codice(v) === LINGUE[lingua].toLowerCase() ? 3 : 0) + (/online|google/i.test(v.name) ? 1 : 0);
  const [migliore] = tutte.filter(v => codice(v).startsWith(lingua)).sort((a, b) => punti(b) - punti(a));
  return migliore ? {voce: migliore, codice: migliore.lang} : {voce: principale, codice: LINGUE[lingua]};
}
