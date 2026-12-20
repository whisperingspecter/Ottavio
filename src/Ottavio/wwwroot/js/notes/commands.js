// Commands the notes page carries out by itself, without bothering Claude.
// Each command is [pattern, action(page, match, rawPhrase)]: the patterns are Italian because the voice commands are.
// An action that returns false leaves the phrase to the next commands.
import {KIND_LABELS, ROOT_SECTOR} from './graph.js';

const DICTATION = /^.*?(?:prendi nota|prendi un appunto|annota|appunta|segnati|segna|scrivi una nota|nota veloce)\s*(?:che|di|:)?\s*:?\s*/i;

const names = (nodes, limit = 5) => nodes.slice(0, limit).map(n => n.title).join(', ') + (nodes.length > limit ? ` e altri ${nodes.length - limit}` : '');

export function describe(graph, node) {
  if (node.kind === 'folder') {
    const contents = graph.contentsOf(node);
    return `Cartella ${node.title}. Contiene ${contents.length} elementi${contents.length ? ', tra cui ' + names(contents, 3) : ''}.`;
  }
  const links = node.degree ? `${node.degree} collegamenti: ${node.outgoing.length} in uscita e ${node.incoming.length} in entrata.` : 'Nessun collegamento, è una nota isolata.';
  return `${node.title}. ${KIND_LABELS[node.kind]} del settore ${node.sector}. ${links}`;
}

const readAloud = node => !node.preview ? `${node.title} non ha testo da leggere.`
  : `${node.title}. ${node.preview.replace(/ · /g, '. ').replace(/…$/, '. E continua')}.`;

const linksOf = node => (node.outgoing.length ? `Porta a: ${names(node.outgoing)}.` : 'Non porta ad altre note.')
  + (node.incoming.length ? ` È citata da: ${names(node.incoming)}.` : ' Nessuna nota la cita.');

function report(graph) {
  const largest = graph.sectors.filter(s => s !== ROOT_SECTOR).sort((a, b) => graph.notesIn(b).length - graph.notesIn(a).length)[0];
  return `${graph.notes.length} note e ${graph.linkCount} collegamenti, signore.`
    + (largest ? ` Il settore più grande è ${largest}, con ${graph.notesIn(largest).length} note.` : '')
    + (graph.orphans.length === 1 ? ' Una nota è senza collegamenti.' : graph.orphans.length ? ` ${graph.orphans.length} note sono senza collegamenti.` : ' Nessuna nota isolata.');
}

/** Commands that only make sense with a selected note. */
const withSelection = action => p => p.view.selected ? action(p, p.view.selected) : p.say('Prima mi indichi una nota, signore. Per esempio: mostrami l\'indice.');

const showNode = (p, phrase) => {
  const found = p.graph.find(phrase);
  if (!found) return false;
  p.select(found.node);
  p.say(describe(p.graph, found.node));
};

export const COMMANDS = [
  [/^(prendi nota|prendi un appunto|annota|appunta|segna|segnati|scrivi una nota|nota veloce)\b/, (p, _, raw) => {
    const text = raw.replace(DICTATION, '').trim();
    if (text.length >= 3) return p.saveToInbox(text);
    p.awaitingDictation = true;
    p.say('Pronto a scrivere, signore. Cosa annoto?');
  }],
  [/^(?:apri|aprimi|mostrami|fammi vedere) (?:la |le )?cartell[ae] (.+)/, (p, m) => {
    const found = p.graph.find(m[1], n => n.kind === 'folder');
    if (!found) return false;
    p.select(found.node);
    p.open({folder: found.node.path}, `Apro la cartella ${found.node.title}.`);
  }],
  [/^(?:apri|aprimi|avvia|lancia|fai partire)(?: il| la| lo| l| gli| le)?(?: programma| app| applicazione)? (.+)$/, (p, m) => {
    const program = p.findProgram(m[1]);
    if (!program) return false;
    p.open({app: program}, `Apro ${program}, signore.`);
  }],
  [/^(aggiorna|ricarica|rileggi)( la| le| i)? ?(mappa|note|dati)?$/, p => p.reloadMap()],
  [/^(rapporto|diagnostica|riepilogo|situazione)( di stato| generale| delle note)?$/, p => p.say(report(p.graph))],
  [/^(mostra |mostrami |quali sono )?(le )?note (orfane|isolate|senza collegamenti)$/, p => {
    p.overview();
    p.view.highlighted = new Set(p.graph.orphans);
    p.say(p.graph.orphans.length ? `${p.graph.orphans.length} note senza collegamenti, evidenziate in oro: ${names(p.graph.orphans)}.` : 'Nessuna nota isolata, signore. Un archivio impeccabile.');
  }],
  [/note (principali|piu collegate|piu importanti)/, p => {
    const top = p.graph.mostLinked.slice(0, 3);
    p.view.highlighted = new Set(top);
    p.say(`Le note più collegate sono: ${top.map(n => `${n.title}, con ${n.degree}`).join('; ')}.`);
  }],
  [/^(apri|aprila|apri la nota|apri questa)( (in|su) obsidian)?$/, withSelection((p, node) => p.openInObsidian(node))],
  [/^(leggi|leggimi|leggila|leggi la nota|di cosa parla|cosa dice)$/, withSelection((p, node) => p.say(readAloud(node)))],
  [/^(collegamenti|quali sono i collegamenti|a cosa e collegata|chi la cita)$/, withSelection((p, node) => p.say(node.kind === 'folder' ? describe(p.graph, node) : linksOf(node)))],
  [/^(focus|modalita focus|solo questa nota)$/, withSelection((p, node) => {
    p.view.neighborsOnly = !p.view.neighborsOnly;
    p.updateMode();
    p.say(p.view.neighborsOnly ? `Solo ${node.title} e le note collegate.` : 'Di nuovo tutta la mappa.');
  })],
  [/^(indietro|torna indietro|precedente)$/, p => p.back()],
  [/^(mostra|visualizza|riattiva) (tutto|tutti|tutte)|^tutti i settori/, p => { p.showAll(); p.say('Tutti i settori sono di nuovo visibili.'); }],
  [/(nascondi|togli) (le )?cartelle|^solo (le )?note$/, p => { p.showFolders(false); p.say('Nascondo le cartelle: restano solo i collegamenti tra note.'); }],
  [/(mostra|mostrami) (le cartelle|la struttura)/, p => { p.showFolders(true); p.say('Cartelle di nuovo visibili.'); }],
  [/^(?:isola|mostra solo|solo) (?:il |lo |la |le )?(?:settore |cartella )?(.+)/, (p, m) => {
    const sector = p.graph.findSector(m[1]);
    if (!sector) return false;
    p.isolate(sector);
    p.say(`Isolo il settore ${sector}: ${p.graph.notesIn(sector).length} note.`);
  }],
  [/^(?:nascondi|oscura|togli) (?:il |lo |la |i |gli |le )?(?:settore |cartella )?(.+)/, (p, m) => {
    const sector = p.graph.findSector(m[1]);
    if (!sector) return false;
    p.toggleSector(sector, true);
    p.say(`Settore ${sector} nascosto.`);
  }],
  [/(ferma|blocca) (la )?rotazione|stai fermo/, p => { p.setRotation(false); p.say('Rotazione sospesa.'); }],
  [/(avvia|riprendi) (la )?rotazione|^ruota$/, p => { p.setRotation(true); p.say('Rotazione ripresa.'); }],
  [/^(avvicina|ingrandisci|zoom avanti)/, p => { p.view.zoomBy(1.5); p.say('Avvicino.'); }],
  [/^(allontana|rimpicciolisci|zoom indietro)/, p => { p.view.zoomBy(1 / 1.5); p.say('Allontano.'); }],
  [/^(avvia |mostra )?(la )?(timeline|cronologia|linea del tempo)$/, p => p.toggleTimeline()],
  [/^(reset|panoramica|vista generale|centra)$/, p => { p.overview(); p.say('Panoramica completa.'); }],
  [/^(?:cerca|trova|apri|mostra|mostrami|fammi vedere|vai|portami|seleziona|dove si trova)(?: (?:a|al|alla|allo|ai|agli|alle|su|sul|sulla|in|nel|nella))? (.+)/, (p, m) => showNode(p, m[1])],
];

/** A short phrase that is almost exactly a note title. */
export function isNoteTitle(p, phrase) {
  if (phrase.split(' ').length > 5) return false;
  const found = p.graph.find(phrase);
  return !!found && found.score >= 90 && showNode(p, phrase) !== false;
}
