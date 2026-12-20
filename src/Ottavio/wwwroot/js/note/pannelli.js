// I riquadri attorno alla mappa: riepilogo, settori, attività e scheda della nota scelta.
import {$, adattaTela, digita, indicatore, righe} from '../comune/pagina.js';
import {perHtml} from '../comune/testo.js';
import {coloreDi, disegnaOnda} from '../comune/onda.js';
import {GENERI} from './grafo.js';

const GIORNI = 14, LATO_CUORE = 112, LATO_INDICATORE = 84;

export const indirizzoObsidian = (vault, nota) =>
  `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(nota.percorso.replace(/\.md$/, ''))}`;

const voci = (nodi, conGrado) => nodi.map(n =>
  `<button class="voce" data-id="${perHtml(n.id)}"><span>${perHtml(n.titolo)}</span>${conGrado ? `<em>${n.grado}</em>` : ''}</button>`).join('');

export class Pannelli {
  /** azioni: scegli(id), cambiaSettore(nome). */
  constructor(azioni) {
    this.cuore = adattaTela($('#cuore'), LATO_CUORE, LATO_CUORE);
    this.indicatore = adattaTela($('#indicatore'), LATO_INDICATORE, LATO_INDICATORE);
    for (const elenco of ['#principali', '#scheda-collegate']) {
      $(elenco).addEventListener('click', ({target}) => { const voce = target.closest('[data-id]'); if (voce) azioni.scegli(voce.dataset.id); });
    }
    $('#settori').addEventListener('click', ({target}) => { const s = target.closest('[data-settore]'); if (s) azioni.cambiaSettore(s.dataset.settore); });
  }

  riempi(grafo) {
    this.grafo = grafo;
    this.collegate = (grafo.note.length - grafo.orfane.length) / Math.max(1, grafo.note.length) * 100;
    const totaleParole = grafo.note.reduce((somma, n) => somma + n.parole, 0);
    $('#numeri').innerHTML = righe([['Note', grafo.note.length], ['Collegamenti', grafo.collegamenti], ['Cartelle', grafo.nodi.length - grafo.note.length],
      ['Isolate', grafo.orfane.length], ['Parole', totaleParole.toLocaleString('it-IT')]]);
    const massimo = Math.max(1, ...grafo.settori.map(s => grafo.noteDi(s).length));
    $('#settori').innerHTML = grafo.settori.filter(s => grafo.noteDi(s).length).map(s => {
      const quante = grafo.noteDi(s).length;
      return `<button class="settore" data-settore="${perHtml(s)}" style="--tinta:${grafo.colore(s)}"><span>${perHtml(s)}</span><span>${quante}</span><i style="width:${quante / massimo * 100}%"></i></button>`;
    }).join('');
    $('#principali').innerHTML = voci(grafo.principali, true);
    $('#generata').textContent = 'letta alle ' + grafo.generata.slice(11);
    this.#attivita();
  }

  #attivita() {
    const valori = this.grafo.attivita(GIORNI), massimo = Math.max(1, ...valori);
    $('#attivita').innerHTML = valori.map(v => `<i style="height:${Math.max(3, v / massimo * 100)}%" title="${v} note"></i>`).join('');
  }

  segnaSettori(nascosti) {
    for (const s of document.querySelectorAll('.settore')) s.classList.toggle('spento', nascosti.has(s.dataset.settore));
  }

  scheda(nodo) {
    const riquadro = $('#scheda'), cartella = nodo?.genere === 'cartella';
    riquadro.classList.toggle('aperto', !!nodo);
    if (!nodo) return;
    digita($('#scheda-titolo'), nodo.titolo);
    $('#scheda-percorso').textContent = '/' + nodo.percorso.replace(/\.md$/, '');
    const contenuto = cartella ? this.grafo.contenuto(nodo) : [];
    $('#scheda-dati').innerHTML = righe(cartella
      ? [['Tipo', 'Cartella'], ['Elementi', contenuto.length]]
      : [['Tipo', GENERI[nodo.genere] + (nodo.tipo ? ` · ${nodo.tipo}` : '')], ['Settore', nodo.settore], ['Parole', nodo.parole], ['Modificata', nodo.modificata.replace('T', ' ')]]);
    $('#scheda-etichette').innerHTML = nodo.etichette.map(e => `<span class="etichetta">#${perHtml(e)}</span>`).join('');
    $('#scheda-testo').textContent = nodo.anteprima;
    const elenco = (titolo, nodi) => nodi.length ? `<h4>${titolo} · ${nodi.length}</h4>${voci(nodi)}` : '';
    $('#scheda-collegate').innerHTML = cartella ? elenco('Contenuto', contenuto) : elenco('Porta a', nodo.uscita) + elenco('Citata da', nodo.entrata);
    $('#scheda-apri').hidden = $('#scheda-leggi').hidden = cartella;
    $('#scheda-apri').href = indirizzoObsidian(this.grafo.vault, nodo);
  }

  fotogramma(tempo, assistente, entrata) {
    indicatore(this.indicatore, LATO_INDICATORE, this.collegate * entrata, '#00e5ff', tempo, 'COLLEGATE');
    const penna = this.cuore, colore = coloreDi(assistente, '0,150,190'), raggio = 30, nucleo = 18 + assistente.parlato.ampiezza * 14 + Math.sin(tempo * 2);
    penna.clearRect(0, 0, LATO_CUORE, LATO_CUORE);
    penna.save();
    penna.translate(LATO_CUORE / 2, LATO_CUORE / 2);
    disegnaOnda(penna, assistente, {tempo, quante: 48, raggio: raggio + 4, lunghezza: 20, colore});
    penna.strokeStyle = `rgba(${colore},.9)`;
    for (let i = 0; i < 3; i++) { penna.beginPath(); penna.arc(0, 0, raggio, tempo + i * 2.09, tempo + i * 2.09 + 1.4); penna.stroke(); }
    const luce = penna.createRadialGradient(0, 0, 0, 0, 0, nucleo);
    luce.addColorStop(0, '#fff');
    luce.addColorStop(.35, `rgba(${colore},.9)`);
    luce.addColorStop(1, `rgba(${colore},0)`);
    penna.fillStyle = luce;
    penna.beginPath();
    penna.arc(0, 0, nucleo, 0, Math.PI * 2);
    penna.fill();
    penna.restore();
  }
}
