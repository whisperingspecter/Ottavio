// La mappa delle note in memoria: nodi, collegamenti, settori e ricerca per nome.
import {normalizza, parole} from '../comune/testo.js';

const COLORI = ['#00e5ff', '#4f8cff', '#22ffb5', '#ff9b3d', '#b58cff', '#b9f3ff', '#ff7cf2', '#e8ff5c', '#7f93ab', '#ff5f8a'];
const COLORE_RADICE = '#ffc65c';
const VUOTE = new Set('il lo la i gli le un uno una di del dello della dei degli delle da al allo alla ai agli alle ed in nel nella su sul sulla per con nota note cartella settore'.split(' '));
const SOGLIA = 45;

export const GENERI = {home: 'Indice', nota: 'Nota', diario: 'Diario', sistema: 'Pagina di servizio', modello: 'Modello', cartella: 'Cartella'};

const parolePiene = testo => parole(testo).filter(p => !VUOTE.has(p) && !/^\d+$/.test(p));
const simili = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));

export class Grafo {
  constructor({vault, generata, nodi, archi}) {
    this.vault = vault;
    this.generata = generata;
    this.settori = [...new Set(nodi.map(n => n.settore))].sort();
    const conColore = this.settori.filter(s => s !== 'Radice');
    this.colore = settore => settore === 'Radice' ? COLORE_RADICE : COLORI[conColore.indexOf(settore) % COLORI.length];

    this.nodi = nodi.map(n => ({...n, chiavi: parolePiene(n.titolo), colore: this.colore(n.settore), uscita: [], entrata: [], vicini: []}));
    this.perId = new Map(this.nodi.map(n => [n.id, n]));
    this.archi = archi.map(a => ({da: this.perId.get(a.da), a: this.perId.get(a.a), tipo: a.tipo}));
    for (const {da, a, tipo} of this.archi) {
      if (tipo === 'link') { da.uscita.push(a); a.entrata.push(da); }
      else { da.vicini.push(a); a.vicini.push(da); }
    }
    for (const n of this.nodi) n.grado = n.uscita.length + n.entrata.length;

    this.note = this.nodi.filter(n => n.genere !== 'cartella');
    this.orfane = this.note.filter(n => !n.grado);
    this.collegamenti = this.archi.filter(a => a.tipo === 'link').length;
    this.principali = [...this.note].sort((a, b) => b.grado - a.grado).slice(0, 6);
  }

  noteDi(settore) { return this.note.filter(n => n.settore === settore); }

  contenuto(cartella) {
    return cartella.vicini.filter(v => v.genere === 'cartella' ? v.livello === cartella.livello + 1 : v.cartella === cartella.percorso);
  }

  /** Note modificate in ciascuno degli ultimi giorni, oggi per ultimo. */
  attivita(giorni) {
    const oggi = Date.parse(this.generata.slice(0, 10) + 'T12:00:00Z');
    return Array.from({length: giorni}, (_, i) => {
      const giorno = new Date(oggi - (giorni - 1 - i) * 864e5).toISOString().slice(0, 10);
      return this.note.filter(n => n.modificata.startsWith(giorno)).length;
    });
  }

  /** Il nodo che somiglia di più alla frase, con quanto somiglia (da 0 a 100); null sotto la soglia. */
  cerca(frase, filtro = () => true) {
    const cercate = parolePiene(frase);
    if (!cercate.length) return null;
    let migliore = null, punti = 0;
    for (const nodo of this.nodi.filter(filtro)) {
      const trovate = cercate.filter(p => nodo.chiavi.some(c => simili(c, p))).length;
      if (!trovate) continue;
      const esatto = nodo.chiavi.join(' ') === cercate.join(' ');
      const valore = (esatto ? 100 : trovate / cercate.length * 70 + trovate / nodo.chiavi.length * 25)
        - (nodo.genere === 'cartella' ? 4 : 0) - (nodo.genere === 'diario' ? 2 : 0) + Math.min(nodo.grado, 20) * .1;
      if (valore > punti) { punti = valore; migliore = nodo; }
    }
    return punti >= SOGLIA ? {nodo: migliore, punti} : null;
  }

  cercaSettore(frase) {
    const testo = ` ${normalizza(frase).replace(/\bin box\b/g, 'inbox')} `;
    return this.settori.find(s => testo.includes(` ${normalizza(s)} `))
      ?? this.settori.find(s => parole(s).some(p => testo.includes(` ${p} `))) ?? null;
  }

  suggerisci(testo, quanti = 8) {
    const cercate = parole(testo);
    if (!cercate.length) return [];
    return this.nodi.filter(n => cercate.every(p => parole(n.titolo).some(c => c.startsWith(p))))
      .sort((a, b) => b.grado - a.grado).slice(0, quanti);
  }
}
