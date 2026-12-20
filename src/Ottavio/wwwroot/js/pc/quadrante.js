// Il quadrante al centro della pagina del PC: un orologio da taschino con il papillon di Ottavio.
import {$, adattaTela, nidoDApe, scrittaInCerchio} from '../comune/pagina.js';
import {coloreDi, disegnaOnda} from '../comune/onda.js';

const GIRO = Math.PI * 2, OTTONE = '235,180,95';
const PULVISCOLO = Array.from({length: 140}, () => ({angolo: Math.random() * GIRO, raggio: 120 + Math.random() * 500, velocita: (Math.random() - .5) * .004, luce: Math.random()}));

export class Quadrante {
  constructor() {
    this.misura();
    addEventListener('resize', () => this.misura());
  }

  misura() {
    this.penna = adattaTela($('#quadrante'), innerWidth, innerHeight);
    this.sfondo = nidoDApe(innerWidth, innerHeight, OTTONE);
    this.x = innerWidth / 2;
    this.y = innerHeight / 2 - 20;
    this.raggio = Math.min(innerWidth * .3, innerHeight * .32);
  }

  contiene(x, y) { return Math.hypot(x - this.x, y - this.y) < this.raggio * .5; }

  fotogramma(tempo, assistente, entrata) {
    const {penna, raggio} = this, colore = coloreDi(assistente, OTTONE), {ampiezza} = assistente.parlato;
    const arco = (r, da, a, tinta, spessore) => { penna.strokeStyle = tinta; penna.lineWidth = spessore; penna.beginPath(); penna.arc(0, 0, r, da, a); penna.stroke(); };
    penna.fillStyle = '#070503';
    penna.fillRect(0, 0, innerWidth, innerHeight);
    penna.drawImage(this.sfondo, 0, 0);
    penna.fillStyle = `rgb(${colore})`;
    for (const p of PULVISCOLO) {
      p.angolo += p.velocita * (1 + ampiezza * 3 + (assistente.lavora ? 2 : 0));
      penna.globalAlpha = .25 + p.luce * .5;
      penna.fillRect(this.x + Math.cos(p.angolo) * p.raggio, this.y + Math.sin(p.angolo) * p.raggio * .55, 1 + p.luce * 1.5, 1 + p.luce * 1.5);
    }
    penna.globalAlpha = 1;
    penna.save();
    penna.translate(this.x, this.y);
    penna.scale(entrata, entrata);

    // cassa e minuti
    arco(raggio * 1.12, 0, GIRO, `rgba(${colore},.18)`, 10);
    arco(raggio * 1.12, tempo * .2, tempo * .2 + 1.1, `rgba(${colore},.7)`, 3);
    arco(raggio * 1.12, tempo * .2 + Math.PI, tempo * .2 + Math.PI + 1.1, `rgba(${colore},.7)`, 3);
    for (let i = 0; i < 60; i++) {
      penna.save();
      penna.rotate(i / 60 * GIRO);
      penna.fillStyle = `rgba(${colore},${i % 5 ? .3 : .8})`;
      penna.fillRect(-1, -raggio, i % 5 ? 1 : 3, i % 5 ? 7 : 16);
      penna.restore();
    }
    scrittaInCerchio(penna, ' OTTAVIO · AL SUO SERVIZIO · ', raggio * 1.24, -tempo * .03, `rgba(${colore},.5)`);

    // lancette con l'ora vera
    const ora = new Date(), secondi = ora.getSeconds() + ora.getMilliseconds() / 1000, minuti = ora.getMinutes() + secondi / 60;
    for (const [quanto, da, a, spessore] of [[(ora.getHours() % 12 + minuti / 60) / 12, .66, .78, 5], [minuti / 60, .66, .9, 3], [secondi / 60, .66, .95, 1]]) {
      penna.save();
      penna.rotate(quanto * GIRO);
      penna.strokeStyle = `rgba(${colore},.95)`;
      penna.lineWidth = spessore;
      penna.beginPath();
      penna.moveTo(0, -raggio * da);
      penna.lineTo(0, -raggio * a);
      penna.stroke();
      penna.restore();
    }

    disegnaOnda(penna, assistente, {tempo, quante: 96, raggio: raggio * .46, lunghezza: raggio * .18, colore});
    arco(raggio * .42, 0, GIRO, `rgba(${colore},.8)`, 2);
    this.#papillon(raggio * .3 * (1 + ampiezza * .12), colore);
    penna.restore();
  }

  #papillon(lato, colore) {
    const {penna} = this;
    penna.fillStyle = `rgba(${colore},.9)`;
    penna.shadowColor = `rgb(${colore})`;
    penna.shadowBlur = 24;
    for (const verso of [1, -1]) {
      const x = quanto => verso * lato * quanto;
      penna.beginPath();
      penna.moveTo(x(.06), -lato * .12);
      penna.bezierCurveTo(x(.4), -lato * .3, x(.7), -lato * .5, x(.95), -lato * .5);
      penna.bezierCurveTo(x(1.1), -lato * .2, x(1.1), lato * .2, x(.95), lato * .5);
      penna.bezierCurveTo(x(.7), lato * .5, x(.4), lato * .3, x(.06), lato * .12);
      penna.closePath();
      penna.fill();
    }
    penna.shadowBlur = 0;
    penna.fillStyle = '#fff6e2';
    penna.beginPath();
    penna.ellipse(0, 0, lato * .17, lato * .2, 0, 0, GIRO);
    penna.fill();
  }
}
