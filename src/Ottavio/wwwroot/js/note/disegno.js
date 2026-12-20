// Disegna la mappa: cielo, quadrante, collegamenti, impulsi e nodi.
import {$, adattaTela, esagono, nidoDApe, nuovaTela, scrittaInCerchio} from '../comune/pagina.js';
import {GENERI} from './grafo.js';

const GIRO = Math.PI * 2;
const ORO = '#ffc65c', AZZURRO = '#00e5ff';
const SCRITTA = ' OTTAVIO · LE SUE NOTE, IN ORDINE · ';
const TITOLI = 'Orbitron, Bahnschrift, sans-serif', TESTI = 'Rajdhani, Segoe UI, sans-serif';

const STELLE = Array.from({length: 900}, () => {
  const altezza = Math.random() * 2 - 1, angolo = Math.random() * GIRO, raggio = 1800 + Math.random() * 1800, piano = Math.sqrt(1 - altezza ** 2);
  return {x: raggio * piano * Math.cos(angolo), y: raggio * altezza, z: raggio * piano * Math.sin(angolo), grande: Math.random() * 1.4 + .3, fase: Math.random() * GIRO, colore: Math.random() < .12 ? '#ffd9a0' : '#bff6ff'};
});

const aloni = new Map();
function alone(colore) {
  if (!aloni.has(colore)) {
    const [tela, penna] = nuovaTela(64, 64), sfumatura = penna.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [dove, opacita] of [[0, 'ff'], [.22, 'aa'], [.5, '22'], [1, '00']]) sfumatura.addColorStop(dove, colore + opacita);
    penna.fillStyle = sfumatura;
    penna.fillRect(0, 0, 64, 64);
    aloni.set(colore, tela);
  }
  return aloni.get(colore);
}

const curva = (da, a, piega) => [da.sx, da.sy, (da.sx + a.sx) / 2 - (a.sy - da.sy) * piega, (da.sy + a.sy) / 2 + (a.sx - da.sx) * piega, a.sx, a.sy];
const alContrario = ([x0, y0, x1, y1, x2, y2]) => [x2, y2, x1, y1, x0, y0];
const punto = ([x0, y0, x1, y1, x2, y2], t) => {
  const u = 1 - t;
  return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2];
};
/** Solo il primo tratto della curva, fino a t. */
const primoTratto = (c, t) => [c[0], c[1], c[0] + (c[2] - c[0]) * t, c[1] + (c[3] - c[1]) * t, ...punto(c, t)];
const limita = (valore, minimo) => Math.max(minimo, Math.min(1, valore));

export class Disegno {
  #impulsi = [];

  constructor(vista) {
    this.vista = vista;
    this.misura();
    addEventListener('resize', () => this.misura());
  }

  misura() {
    this.larghezza = innerWidth;
    this.altezza = innerHeight;
    this.cielo = adattaTela($('#cielo'), innerWidth, innerHeight);
    this.penna = adattaTela($('#mappa'), innerWidth, innerHeight);
    this.sfondo = nidoDApe(innerWidth, innerHeight, '0,229,255');
  }

  /** voce: quanto sta parlando Ottavio, da 0 a 1. */
  fotogramma(tempo, voce) {
    const {vista, penna} = this;
    vista.proietta(this.larghezza, this.altezza);
    this.#cielo();
    penna.clearRect(0, 0, this.larghezza, this.altezza);
    this.#quadrante(tempo, voce);
    const vicini = vista.scelto && vista.vicini(vista.scelto);
    const nodi = vista.grafo.nodi.filter(n => vista.visibile(n) && !(vista.soloVicini && vicini && !vicini.has(n))).sort((a, b) => b.fondo - a.fondo);
    const spento = n => (vicini && !vicini.has(n)) || (vista.evidenziati && !vista.evidenziati.has(n));
    penna.globalCompositeOperation = 'lighter';
    this.#collegamenti(tempo);
    this.#pulsa(voce);
    for (const n of nodi) this.#nodo(n, tempo, (spento(n) ? .28 : 1) * limita(1 - n.fondo / 900, .25));
    this.#onde(tempo);
    penna.globalCompositeOperation = 'source-over';
    for (const n of nodi) this.#etichetta(n, vicini, spento(n));
    penna.globalAlpha = 1;
    if (vista.scelto?.scala) this.#scelta(vista.scelto, tempo);
  }

  #arco(raggio, da, a, colore, spessore = 1, x = 0, y = 0) {
    const {penna} = this;
    penna.strokeStyle = colore;
    penna.lineWidth = spessore;
    penna.beginPath();
    penna.arc(x, y, raggio, da, a);
    penna.stroke();
  }

  #cielo() {
    const {cielo, larghezza, altezza} = this;
    cielo.fillStyle = '#01050b';
    cielo.fillRect(0, 0, larghezza, altezza);
    cielo.drawImage(this.sfondo, 0, 0);
    for (const s of STELLE) {
      const [x, y, z] = this.vista.orienta(s.x, s.y, s.z), profondita = z + 2600;
      if (profondita < 200) continue;
      const scala = 1300 / profondita, lato = s.grande * Math.min(1.6, scala * 1.4);
      s.fase += .03;
      cielo.globalAlpha = (.55 + .25 * Math.sin(s.fase)) * Math.min(1, scala * 1.5);
      cielo.fillStyle = s.colore;
      cielo.fillRect(larghezza / 2 + x * scala, altezza / 2 + y * scala, lato, lato);
    }
    cielo.globalAlpha = 1;
  }

  #quadrante(tempo, voce) {
    const {penna} = this, raggio = Math.min(this.larghezza, this.altezza) * .44, luce = voce * .4;
    penna.save();
    penna.translate(this.larghezza / 2, this.altezza / 2);
    for (let i = 0; i < 48; i++) {
      const inizio = tempo * .06 + i / 48 * GIRO;
      if (i % 7 !== 3) this.#arco(raggio * 1.1, inizio, inizio + .1, `rgba(0,229,255,${.16 + luce})`, 3);
    }
    for (let i = 0; i < 4; i++) this.#arco(raggio, tempo * .15 + i * GIRO / 4, tempo * .15 + i * GIRO / 4 + .9, `rgba(0,229,255,${.25 + luce})`, 2);
    for (let i = 0; i < 3; i++) this.#arco(raggio * .9, -tempo * .25 + i * GIRO / 3, -tempo * .25 + i * GIRO / 3 + .35, 'rgba(255,198,92,.3)', 1.5);
    this.#arco(raggio * .78, 0, GIRO, 'rgba(0,229,255,.05)');
    penna.strokeStyle = 'rgba(0,229,255,.2)';
    for (let i = 0; i < 120; i++) {
      const angolo = i / 120 * GIRO - tempo * .05, da = raggio * 1.03, a = da + (i % 10 ? 4 : 11);
      penna.beginPath();
      penna.moveTo(Math.cos(angolo) * da, Math.sin(angolo) * da);
      penna.lineTo(Math.cos(angolo) * a, Math.sin(angolo) * a);
      penna.stroke();
    }
    scrittaInCerchio(penna, SCRITTA, raggio * 1.17, tempo * .035, 'rgba(0,229,255,.38)');
    penna.restore();
  }

  #collegamenti(tempo) {
    const {penna, vista} = this, {scelto, evidenziati} = vista, crescita = Math.min(1, (tempo - vista.sceltoDa) * 1.6);
    for (const arco of vista.grafo.archi) {
      if (!vista.arcoVisibile(arco)) continue;
      const {da, a, tipo} = arco, link = tipo === 'link', suo = scelto && (da === scelto || a === scelto);
      if (vista.soloVicini && scelto && !suo) continue;
      let forza = (link ? .38 : .12) * limita(1 - (da.fondo + a.fondo) / 1400, .15) * Math.min(da.comparsa, a.comparsa);
      if (scelto) forza = suo ? .95 : forza * .22;
      if (evidenziati && !evidenziati.has(da) && !evidenziati.has(a)) forza *= .3;
      let linea = curva(da, a, link ? .14 : 0);
      penna.lineWidth = suo ? 1.8 : link ? 1 : .7;
      penna.setLineDash(link || suo ? [] : [3, 4]);
      if (suo) {   // il collegamento cresce a partire dalla nota scelta
        linea = primoTratto(a === scelto ? alContrario(linea) : linea, crescita);
        penna.strokeStyle = ORO;
      } else if (link) {
        const sfumatura = penna.createLinearGradient(da.sx, da.sy, a.sx, a.sy);
        sfumatura.addColorStop(0, da.colore);
        sfumatura.addColorStop(1, a.colore);
        penna.strokeStyle = sfumatura;
      } else penna.strokeStyle = AZZURRO;
      penna.globalAlpha = forza;
      penna.beginPath();
      penna.moveTo(linea[0], linea[1]);
      penna.quadraticCurveTo(...linea.slice(2));
      penna.stroke();
    }
    penna.setLineDash([]);
  }

  /** Puntini luminosi con la scia, che corrono lungo i collegamenti. */
  #pulsa(voce) {
    const {penna, vista} = this, {scelto} = vista, link = vista.grafo.archi.filter(a => a.tipo === 'link' && vista.arcoVisibile(a));
    const nuovo = (tra, velocita, caldo) => {
      const arco = tra[Math.floor(Math.random() * tra.length)];
      if (arco) this.#impulsi.push({arco, t: 0, velocita, caldo, indietro: caldo ? arco.a === scelto : Math.random() < .5});
    };
    if (Math.random() < .35 + voce * .5) nuovo(link, .006 + Math.random() * .012, false);
    if (scelto && Math.random() < .5) nuovo(link.filter(a => a.da === scelto || a.a === scelto), .018, true);
    this.#impulsi = this.#impulsi.filter(i => (i.t += i.velocita) < 1 && vista.arcoVisibile(i.arco)).slice(-220);
    for (const {arco, t, caldo, indietro} of this.#impulsi) {
      const andata = curva(arco.da, arco.a, .14), linea = indietro ? alContrario(andata) : andata, luce = Math.sin(t * Math.PI) * (scelto && !caldo ? .3 : 1);
      for (let coda = 0; coda < 5 && t > coda * .025; coda++) {
        const [x, y] = punto(linea, t - coda * .025), lato = (caldo ? 15 : 10) * (1 - coda * .17);
        penna.globalAlpha = luce * (1 - coda * .2);
        penna.drawImage(alone(caldo ? ORO : '#7df9ff'), x - lato / 2, y - lato / 2, lato, lato);
      }
    }
  }

  #nodo(n, tempo, forza) {
    const {penna} = this, raggio = n.raggio * n.scala * n.comparsa, luce = raggio * (n.genere === 'home' ? 7 : 5.2) * (1 + .12 * Math.sin(tempo * 2 + n.fase));
    penna.globalAlpha = forza * .8;
    penna.drawImage(alone(n.colore), n.sx - luce / 2, n.sy - luce / 2, luce, luce);
    penna.globalAlpha = forza;
    if (n.genere === 'cartella') {
      penna.strokeStyle = n.colore;
      penna.lineWidth = 1.2;
      for (const [quanto, verso] of [[1.35, .5], [.75, -.9]]) { esagono(penna, n.sx, n.sy, raggio * quanto, tempo * verso); penna.stroke(); }
      return;
    }
    penna.fillStyle = '#eaffff';
    penna.beginPath();
    penna.arc(n.sx, n.sy, Math.max(.9, raggio * .45), 0, GIRO);
    penna.fill();
    if (n.genere === 'home') for (let i = 0; i < 3; i++) this.#arco(raggio * (1.1 + i * .45), tempo * (i % 2 ? -1.1 : .7) + i, tempo * (i % 2 ? -1.1 : .7) + i + 3.6 - i * .6, 'rgba(255,198,92,.85)', 1.2, n.sx, n.sy);
    else if (n.grado >= 4 && raggio > 2.5) {
      penna.strokeStyle = n.colore;
      penna.lineWidth = .8;
      penna.globalAlpha = forza * .5;
      penna.beginPath();
      penna.ellipse(n.sx, n.sy, raggio * 1.9, raggio * .8, n.fase, 0, GIRO);
      penna.stroke();
    }
  }

  #onde(tempo) {
    const {penna, vista} = this;
    vista.onde = vista.onde.filter(o => tempo - o.da < 1.3);
    for (const {nodo, da, colore} of vista.onde) {
      for (const ritardo of [0, .2]) {
        const avanzamento = (tempo - da - ritardo) / 1.1;
        if (avanzamento < 0 || avanzamento > 1 || !nodo.scala) continue;
        penna.globalAlpha = (1 - avanzamento) * .8;
        this.#arco(nodo.raggio * nodo.scala + avanzamento * 110, 0, GIRO, colore, 2 * (1 - avanzamento), nodo.sx, nodo.sy);
      }
    }
  }

  #etichetta(n, vicini, spento) {
    const {penna, vista} = this, evidenziato = vista.evidenziati?.has(n);
    if (!(n.importante || n === vista.sotto || vicini?.has(n) || evidenziato || (vista.zoom > 1.6 && n.scala > 1.1))) return;
    penna.globalAlpha = (spento ? .25 : .92) * n.comparsa * limita(1 - n.fondo / 900, .3);
    penna.font = n.importante ? `600 10px ${TITOLI}` : `500 12px ${TESTI}`;
    penna.fillStyle = n.genere === 'home' || evidenziato ? ORO : n.genere === 'cartella' ? n.colore : '#cdf7ff';
    penna.textAlign = 'center';
    penna.fillText(n.genere === 'cartella' ? n.titolo.toUpperCase() : n.titolo, n.sx, n.sy - n.raggio * n.scala - 8);
  }

  /** Mirino e didascalia attorno alla nota scelta. */
  #scelta(n, tempo) {
    const {penna} = this, entrata = 1 - (1 - Math.min(1, (tempo - this.vista.sceltoDa) / .6)) ** 3, raggio = n.raggio * n.scala + 14 + (1 - entrata) * 110;
    penna.save();
    penna.translate(n.sx, n.sy);
    penna.globalAlpha = .4 + .6 * entrata;
    for (let i = 0; i < 4; i++) this.#arco(raggio, tempo * 1.4 + i * GIRO / 4, tempo * 1.4 + i * GIRO / 4 + .7, ORO, 1.6);
    const aSinistra = n.sx + raggio + 250 > this.larghezza, verso = aSinistra ? -1 : 1, x = verso * (raggio + 52), y = -raggio - 40;
    penna.strokeStyle = AZZURRO;
    penna.beginPath();
    penna.moveTo(verso * raggio * .7, -raggio * .7);
    penna.lineTo(x - verso * 10, y);
    penna.lineTo(x + verso * 175, y);
    penna.stroke();
    penna.fillStyle = 'rgba(0,20,32,.6)';
    penna.fillRect(aSinistra ? x - 175 : x, y - 22, 175, 44);
    penna.textAlign = aSinistra ? 'right' : 'left';
    penna.font = `600 11px ${TITOLI}`;
    penna.fillStyle = '#fff';
    penna.fillText(n.titolo.toUpperCase().slice(0, 22), x, y - 7);
    penna.font = `500 12px ${TESTI}`;
    penna.fillStyle = ORO;
    penna.fillText(`${GENERI[n.genere]} · ${n.genere === 'cartella' ? `${this.vista.grafo.contenuto(n).length} elementi` : `${n.grado} collegamenti`}`, x, y + 13);
    penna.restore();
  }
}
