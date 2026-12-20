// The boxes around the map: summary, sectors, activity and the card of the selected note.
import {$, fitCanvas, gauge, rows, typeInto} from '../shared/page.js';
import {escapeHtml} from '../shared/text.js';
import {colorOf, drawWaveform} from '../shared/waveform.js';
import {KIND_LABELS} from './graph.js';

const ACTIVITY_DAYS = 14, CORE_SIZE = 112, GAUGE_SIZE = 84;

export const obsidianUrl = (vault, note) =>
  `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(note.path.replace(/\.md$/, ''))}`;

const items = (nodes, withDegree) => nodes.map(n =>
  `<button class="item" data-id="${escapeHtml(n.id)}"><span>${escapeHtml(n.title)}</span>${withDegree ? `<em>${n.degree}</em>` : ''}</button>`).join('');

export class Panels {
  /** actions: select(id), toggleSector(name). */
  constructor(actions) {
    this.core = fitCanvas($('#core'), CORE_SIZE, CORE_SIZE);
    this.gauge = fitCanvas($('#gauge'), GAUGE_SIZE, GAUGE_SIZE);
    for (const list of ['#top-notes', '#card-links']) {
      $(list).addEventListener('click', ({target}) => { const item = target.closest('[data-id]'); if (item) actions.select(item.dataset.id); });
    }
    $('#sectors').addEventListener('click', ({target}) => { const s = target.closest('[data-sector]'); if (s) actions.toggleSector(s.dataset.sector); });
  }

  fill(graph) {
    this.graph = graph;
    this.linkedPercent = (graph.notes.length - graph.orphans.length) / Math.max(1, graph.notes.length) * 100;
    const totalWords = graph.notes.reduce((sum, n) => sum + n.words, 0);
    $('#stats').innerHTML = rows([['Note', graph.notes.length], ['Collegamenti', graph.linkCount], ['Cartelle', graph.nodes.length - graph.notes.length],
      ['Isolate', graph.orphans.length], ['Parole', totalWords.toLocaleString('it-IT')]]);
    const largest = Math.max(1, ...graph.sectors.map(s => graph.notesIn(s).length));
    $('#sectors').innerHTML = graph.sectors.filter(s => graph.notesIn(s).length).map(s => {
      const count = graph.notesIn(s).length;
      return `<button class="sector" data-sector="${escapeHtml(s)}" style="--tint:${graph.colorOf(s)}"><span>${escapeHtml(s)}</span><span>${count}</span><i style="width:${count / largest * 100}%"></i></button>`;
    }).join('');
    $('#top-notes').innerHTML = items(graph.mostLinked, true);
    $('#generated').textContent = 'letta alle ' + graph.generatedAt.slice(11);
    this.#fillActivity();
  }

  #fillActivity() {
    const values = this.graph.activity(ACTIVITY_DAYS), max = Math.max(1, ...values);
    $('#activity').innerHTML = values.map(v => `<i style="height:${Math.max(3, v / max * 100)}%" title="${v} note"></i>`).join('');
  }

  markSectors(hidden) {
    for (const s of document.querySelectorAll('.sector')) s.classList.toggle('muted', hidden.has(s.dataset.sector));
  }

  showCard(node) {
    const isFolder = node?.kind === 'folder';
    $('#card').classList.toggle('open', !!node);
    if (!node) return;
    typeInto($('#card-title'), node.title);
    $('#card-path').textContent = '/' + node.path.replace(/\.md$/, '');
    const contents = isFolder ? this.graph.contentsOf(node) : [];
    $('#card-meta').innerHTML = rows(isFolder
      ? [['Tipo', 'Cartella'], ['Elementi', contents.length]]
      : [['Tipo', KIND_LABELS[node.kind] + (node.type ? ` · ${node.type}` : '')], ['Settore', node.sector], ['Parole', node.words], ['Modificata', node.modified.replace('T', ' ')]]);
    $('#card-tags').innerHTML = node.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join('');
    $('#card-text').textContent = node.preview;
    const list = (title, nodes) => nodes.length ? `<h4>${title} · ${nodes.length}</h4>${items(nodes)}` : '';
    $('#card-links').innerHTML = isFolder ? list('Contenuto', contents) : list('Porta a', node.outgoing) + list('Citata da', node.incoming);
    $('#card-open').hidden = $('#card-read').hidden = isFolder;
    $('#card-open').href = obsidianUrl(this.graph.vault, node);
  }

  frame(time, assistant, entry) {
    gauge(this.gauge, GAUGE_SIZE, this.linkedPercent * entry, '#00e5ff', time, 'COLLEGATE');
    const ctx = this.core, color = colorOf(assistant, '0,150,190'), radius = 30, nucleus = 18 + assistant.speaker.amplitude * 14 + Math.sin(time * 2);
    ctx.clearRect(0, 0, CORE_SIZE, CORE_SIZE);
    ctx.save();
    ctx.translate(CORE_SIZE / 2, CORE_SIZE / 2);
    drawWaveform(ctx, assistant, {time, count: 48, radius: radius + 4, length: 20, color});
    ctx.strokeStyle = `rgba(${color},.9)`;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, radius, time + i * 2.09, time + i * 2.09 + 1.4); ctx.stroke(); }
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, nucleus);
    light.addColorStop(0, '#fff');
    light.addColorStop(.35, `rgba(${color},.9)`);
    light.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(0, 0, nucleus, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
