// The note map in memory: nodes, links, sectors and search by name.
import {normalize, words} from '../shared/text.js';

const SECTOR_COLORS = ['#00e5ff', '#4f8cff', '#22ffb5', '#ff9b3d', '#b58cff', '#b9f3ff', '#ff7cf2', '#e8ff5c', '#7f93ab', '#ff5f8a'];
const ROOT_COLOR = '#ffc65c';
/** Italian filler words ignored when matching a phrase against titles. */
const STOP_WORDS = new Set('il lo la i gli le un uno una di del dello della dei degli delle da al allo alla ai agli alle ed in nel nella su sul sulla per con nota note cartella settore'.split(' '));
const MIN_SCORE = 45;

/** Must match MapBuilder.RootSector on the server. */
export const ROOT_SECTOR = 'Radice';

/** Display names of the node kinds sent by the server. */
export const KIND_LABELS = {home: 'Indice', note: 'Nota', journal: 'Diario', system: 'Pagina di servizio', template: 'Modello', folder: 'Cartella'};

const keywords = text => words(text).filter(w => !STOP_WORDS.has(w) && !/^\d+$/.test(w));
const similar = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));

export class Graph {
  constructor({vault, generatedAt, nodes, edges}) {
    this.vault = vault;
    this.generatedAt = generatedAt;
    this.sectors = [...new Set(nodes.map(n => n.sector))].sort();
    const colored = this.sectors.filter(s => s !== ROOT_SECTOR);
    this.colorOf = sector => sector === ROOT_SECTOR ? ROOT_COLOR : SECTOR_COLORS[colored.indexOf(sector) % SECTOR_COLORS.length];

    this.nodes = nodes.map(n => ({...n, keywords: keywords(n.title), color: this.colorOf(n.sector), outgoing: [], incoming: [], neighbors: []}));
    this.byId = new Map(this.nodes.map(n => [n.id, n]));
    this.edges = edges.map(e => ({from: this.byId.get(e.from), to: this.byId.get(e.to), kind: e.kind}));
    for (const {from, to, kind} of this.edges) {
      if (kind === 'link') { from.outgoing.push(to); to.incoming.push(from); }
      else { from.neighbors.push(to); to.neighbors.push(from); }
    }
    for (const n of this.nodes) n.degree = n.outgoing.length + n.incoming.length;

    this.notes = this.nodes.filter(n => n.kind !== 'folder');
    this.orphans = this.notes.filter(n => !n.degree);
    this.linkCount = this.edges.filter(e => e.kind === 'link').length;
    this.mostLinked = [...this.notes].sort((a, b) => b.degree - a.degree).slice(0, 6);
  }

  notesIn(sector) { return this.notes.filter(n => n.sector === sector); }

  contentsOf(folder) {
    return folder.neighbors.filter(n => n.kind === 'folder' ? n.depth === folder.depth + 1 : n.folder === folder.path);
  }

  /** Notes modified on each of the last days, today last. */
  activity(days) {
    const today = Date.parse(this.generatedAt.slice(0, 10) + 'T12:00:00Z');
    return Array.from({length: days}, (_, i) => {
      const day = new Date(today - (days - 1 - i) * 864e5).toISOString().slice(0, 10);
      return this.notes.filter(n => n.modified.startsWith(day)).length;
    });
  }

  /** The node most similar to the phrase, with its score (0 to 100); null below the threshold. */
  find(phrase, filter = () => true) {
    const wanted = keywords(phrase);
    if (!wanted.length) return null;
    let best = null, bestScore = 0;
    for (const node of this.nodes.filter(filter)) {
      const hits = wanted.filter(w => node.keywords.some(k => similar(k, w))).length;
      if (!hits) continue;
      const exact = node.keywords.join(' ') === wanted.join(' ');
      const score = (exact ? 100 : hits / wanted.length * 70 + hits / node.keywords.length * 25)
        - (node.kind === 'folder' ? 4 : 0) - (node.kind === 'journal' ? 2 : 0) + Math.min(node.degree, 20) * .1;
      if (score > bestScore) { bestScore = score; best = node; }
    }
    return bestScore >= MIN_SCORE ? {node: best, score: bestScore} : null;
  }

  findSector(phrase) {
    const text = ` ${normalize(phrase).replace(/\bin box\b/g, 'inbox')} `;
    return this.sectors.find(s => text.includes(` ${normalize(s)} `))
      ?? this.sectors.find(s => words(s).some(w => text.includes(` ${w} `))) ?? null;
  }

  suggest(text, limit = 8) {
    const typed = words(text);
    if (!typed.length) return [];
    return this.nodes.filter(n => typed.every(t => words(n.title).some(w => w.startsWith(t))))
      .sort((a, b) => b.degree - a.degree).slice(0, limit);
  }
}
