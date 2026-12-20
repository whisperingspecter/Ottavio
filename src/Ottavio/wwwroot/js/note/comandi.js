// I comandi che la pagina delle note esegue da sola, senza disturbare Claude.
// Ogni comando è [modello, azione(pagina, corrispondenza, frase originale)].
// Un'azione che restituisce false lascia la frase ai comandi successivi.
import {GENERI} from './grafo.js';

const NOTA_DETTATA = /^.*?(?:prendi nota|prendi un appunto|annota|appunta|segnati|segna|scrivi una nota|nota veloce)\s*(?:che|di|:)?\s*:?\s*/i;

const nomi = (nodi, quanti = 5) => nodi.slice(0, quanti).map(n => n.titolo).join(', ') + (nodi.length > quanti ? ` e altri ${nodi.length - quanti}` : '');

export function descrivi(grafo, nodo) {
  if (nodo.genere === 'cartella') {
    const contenuto = grafo.contenuto(nodo);
    return `Cartella ${nodo.titolo}. Contiene ${contenuto.length} elementi${contenuto.length ? ', tra cui ' + nomi(contenuto, 3) : ''}.`;
  }
  const collegamenti = nodo.grado ? `${nodo.grado} collegamenti: ${nodo.uscita.length} in uscita e ${nodo.entrata.length} in entrata.` : 'Nessun collegamento, è una nota isolata.';
  return `${nodo.titolo}. ${GENERI[nodo.genere]} del settore ${nodo.settore}. ${collegamenti}`;
}

const leggi = nodo => !nodo.anteprima ? `${nodo.titolo} non ha testo da leggere.`
  : `${nodo.titolo}. ${nodo.anteprima.replace(/ · /g, '. ').replace(/…$/, '. E continua')}.`;

const collegate = nodo => (nodo.uscita.length ? `Porta a: ${nomi(nodo.uscita)}.` : 'Non porta ad altre note.')
  + (nodo.entrata.length ? ` È citata da: ${nomi(nodo.entrata)}.` : ' Nessuna nota la cita.');

function rapporto(grafo) {
  const grande = grafo.settori.filter(s => s !== 'Radice').sort((a, b) => grafo.noteDi(b).length - grafo.noteDi(a).length)[0];
  return `${grafo.note.length} note e ${grafo.collegamenti} collegamenti, signore.`
    + (grande ? ` Il settore più grande è ${grande}, con ${grafo.noteDi(grande).length} note.` : '')
    + (grafo.orfane.length ? ` ${grafo.orfane.length} note sono senza collegamenti.` : ' Nessuna nota isolata.');
}

/** Comandi che valgono solo se c'è una nota scelta. */
const conNota = azione => p => p.vista.scelto ? azione(p, p.vista.scelto) : p.di('Prima mi indichi una nota, signore. Per esempio: mostrami l\'indice.');

const mostraNodo = (p, frase) => {
  const trovato = p.grafo.cerca(frase);
  if (!trovato) return false;
  p.scegli(trovato.nodo);
  p.di(descrivi(p.grafo, trovato.nodo));
};

export const COMANDI = [
  [/^(prendi nota|prendi un appunto|annota|appunta|segna|segnati|scrivi una nota|nota veloce)\b/, (p, _, grezza) => {
    const testo = grezza.replace(NOTA_DETTATA, '').trim();
    if (testo.length >= 3) return p.salvaAppunto(testo);
    p.aspettaAppunto = true;
    p.di('Pronto a scrivere, signore. Cosa annoto?');
  }],
  [/^(?:apri|aprimi|mostrami|fammi vedere) (?:la |le )?cartell[ae] (.+)/, (p, m) => {
    const trovata = p.grafo.cerca(m[1], n => n.genere === 'cartella');
    if (!trovata) return false;
    p.scegli(trovata.nodo);
    p.apri({cartella: trovata.nodo.percorso}, `Apro la cartella ${trovata.nodo.titolo}.`);
  }],
  [/^(?:apri|aprimi|avvia|lancia|fai partire)(?: il| la| lo| l| gli| le)?(?: programma| app| applicazione)? (.+)$/, (p, m) => {
    const programma = p.programma(m[1]);
    if (!programma) return false;
    p.apri({app: programma}, `Apro ${programma}, signore.`);
  }],
  [/^(aggiorna|ricarica|rileggi)( la| le| i)? ?(mappa|note|dati)?$/, p => p.aggiornaMappa()],
  [/^(rapporto|diagnostica|riepilogo|situazione)( di stato| generale| delle note)?$/, p => p.di(rapporto(p.grafo))],
  [/^(mostra |mostrami |quali sono )?(le )?note (orfane|isolate|senza collegamenti)$/, p => {
    p.panoramica();
    p.vista.evidenziati = new Set(p.grafo.orfane);
    p.di(p.grafo.orfane.length ? `${p.grafo.orfane.length} note senza collegamenti, evidenziate in oro: ${nomi(p.grafo.orfane)}.` : 'Nessuna nota isolata, signore. Un archivio impeccabile.');
  }],
  [/note (principali|piu collegate|piu importanti)/, p => {
    const prime = p.grafo.principali.slice(0, 3);
    p.vista.evidenziati = new Set(prime);
    p.di(`Le note più collegate sono: ${prime.map(n => `${n.titolo}, con ${n.grado}`).join('; ')}.`);
  }],
  [/^(apri|aprila|apri la nota|apri questa)( (in|su) obsidian)?$/, conNota((p, nodo) => p.apriInObsidian(nodo))],
  [/^(leggi|leggimi|leggila|leggi la nota|di cosa parla|cosa dice)$/, conNota((p, nodo) => p.di(leggi(nodo)))],
  [/^(collegamenti|quali sono i collegamenti|a cosa e collegata|chi la cita)$/, conNota((p, nodo) => p.di(nodo.genere === 'cartella' ? descrivi(p.grafo, nodo) : collegate(nodo)))],
  [/^(focus|modalita focus|solo questa nota)$/, conNota((p, nodo) => {
    p.vista.soloVicini = !p.vista.soloVicini;
    p.aggiornaModo();
    p.di(p.vista.soloVicini ? `Solo ${nodo.titolo} e le note collegate.` : 'Di nuovo tutta la mappa.');
  })],
  [/^(indietro|torna indietro|precedente)$/, p => p.indietro()],
  [/^(mostra|visualizza|riattiva) (tutto|tutti|tutte)|^tutti i settori/, p => { p.mostraTutto(); p.di('Tutti i settori sono di nuovo visibili.'); }],
  [/(nascondi|togli) (le )?cartelle|^solo (le )?note$/, p => { p.mostraCartelle(false); p.di('Nascondo le cartelle: restano solo i collegamenti tra note.'); }],
  [/(mostra|mostrami) (le cartelle|la struttura)/, p => { p.mostraCartelle(true); p.di('Cartelle di nuovo visibili.'); }],
  [/^(?:isola|mostra solo|solo) (?:il |lo |la |le )?(?:settore |cartella )?(.+)/, (p, m) => {
    const settore = p.grafo.cercaSettore(m[1]);
    if (!settore) return false;
    p.isola(settore);
    p.di(`Isolo il settore ${settore}: ${p.grafo.noteDi(settore).length} note.`);
  }],
  [/^(?:nascondi|oscura|togli) (?:il |lo |la |i |gli |le )?(?:settore |cartella )?(.+)/, (p, m) => {
    const settore = p.grafo.cercaSettore(m[1]);
    if (!settore) return false;
    p.cambiaSettore(settore, true);
    p.di(`Settore ${settore} nascosto.`);
  }],
  [/(ferma|blocca) (la )?rotazione|stai fermo/, p => { p.ruota(false); p.di('Rotazione sospesa.'); }],
  [/(avvia|riprendi) (la )?rotazione|^ruota$/, p => { p.ruota(true); p.di('Rotazione ripresa.'); }],
  [/^(avvicina|ingrandisci|zoom avanti)/, p => { p.vista.avvicina(1.5); p.di('Avvicino.'); }],
  [/^(allontana|rimpicciolisci|zoom indietro)/, p => { p.vista.avvicina(1 / 1.5); p.di('Allontano.'); }],
  [/^(avvia |mostra )?(la )?(timeline|cronologia|linea del tempo)$/, p => p.cronologia()],
  [/^(reset|panoramica|vista generale|centra)$/, p => { p.panoramica(); p.di('Panoramica completa.'); }],
  [/^(?:cerca|trova|apri|mostra|mostrami|fammi vedere|vai|portami|seleziona|dove si trova)(?: (?:a|al|alla|allo|ai|agli|alle|su|sul|sulla|in|nel|nella))? (.+)/, (p, m) => mostraNodo(p, m[1])],
];

/** Una frase corta che è quasi esattamente il titolo di una nota. */
export function nomeDiNota(p, frase) {
  if (frase.split(' ').length > 5) return false;
  const trovato = p.grafo.cerca(frase);
  return !!trovato && trovato.punti >= 90 && mostraNodo(p, frase) !== false;
}
