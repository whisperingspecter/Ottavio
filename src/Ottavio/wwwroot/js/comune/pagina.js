// Piccoli attrezzi per la pagina e lo sfondo, usati da entrambe le interfacce.
import {perHtml} from './testo.js';

export const $ = selettore => document.querySelector(selettore);

/** Scrive un testo un po' alla volta, come su un terminale. */
export function digita(elemento, testo, ogni = 14) {
  clearInterval(elemento.digitazione);
  elemento.textContent = '';
  let fatti = 0;
  elemento.digitazione = setInterval(() => {
    elemento.textContent = testo.slice(0, fatti += 2);
    if (fatti >= testo.length) clearInterval(elemento.digitazione);
  }, ogni);
}

/** Preferenze di questa pagina, conservate nel browser. */
export function preferenze(ambito, predefinite) {
  const chiave = 'ottavio.' + ambito;
  let salvate = {};
  try { salvate = JSON.parse(localStorage.getItem(chiave)) ?? {}; } catch { /* illeggibili: si riparte da zero */ }
  const valori = {...predefinite, ...salvate};
  return Object.defineProperty(valori, 'salva', {value: () => localStorage.setItem(chiave, JSON.stringify(valori))});
}

export function adattaTela(tela, larghezza, altezza) {
  const densita = Math.min(2, devicePixelRatio || 1), penna = tela.getContext('2d');
  tela.width = larghezza * densita;
  tela.height = altezza * densita;
  tela.style.width = larghezza + 'px';
  tela.style.height = altezza + 'px';
  penna.setTransform(densita, 0, 0, densita, 0, 0);
  return penna;
}

export function esagono(penna, x, y, raggio, giro = 0) {
  penna.beginPath();
  for (let i = 0; i < 6; i++) penna.lineTo(x + raggio * Math.cos(Math.PI / 3 * i + giro), y + raggio * Math.sin(Math.PI / 3 * i + giro));
  penna.closePath();
}

export function nuovaTela(larghezza, altezza) {
  const tela = Object.assign(document.createElement('canvas'), {width: larghezza, height: altezza});
  return [tela, tela.getContext('2d')];
}

/** Trama a nido d'ape per lo sfondo. */
export function nidoDApe(larghezza, altezza, rgb) {
  const [tela, penna] = nuovaTela(larghezza, altezza), lato = 26, passo = lato * Math.sqrt(3);
  penna.strokeStyle = `rgba(${rgb},.045)`;
  for (let y = -passo; y < altezza + passo; y += passo) {
    for (let x = -lato * 3, colonna = 0; x < larghezza + lato * 3; x += lato * 1.5, colonna++) {
      esagono(penna, x, y + (colonna % 2) * passo / 2, lato * .55);
      penna.stroke();
    }
  }
  return tela;
}

/** Indicatore a tre quarti di cerchio con la percentuale al centro. */
export function indicatore(penna, lato, percentuale, colore, tempo, scritta = '') {
  const centro = lato / 2, inizio = .75 * Math.PI;
  const arco = (raggio, da, a) => { penna.beginPath(); penna.arc(centro, centro, raggio, da, a); penna.stroke(); };
  penna.clearRect(0, 0, lato, lato);
  penna.strokeStyle = colore;
  penna.lineWidth = lato * .065;
  penna.globalAlpha = .14;
  arco(lato * .38, inizio, 2.25 * Math.PI);
  penna.globalAlpha = 1;
  Object.assign(penna, {shadowColor: colore, shadowBlur: 10});
  arco(lato * .38, inizio, inizio + 1.5 * Math.PI * percentuale / 100);
  penna.shadowBlur = 0;
  penna.lineWidth = 1;
  penna.strokeStyle = 'rgba(255,198,92,.6)';
  arco(lato * .29, tempo, tempo + 1.2);
  penna.textAlign = 'center';
  penna.fillStyle = '#fff';
  penna.font = `700 ${lato * .17}px Orbitron, Bahnschrift, sans-serif`;
  penna.fillText(Math.round(percentuale) + '%', centro, centro + lato * .05);
  penna.font = `500 ${lato * .077}px Orbitron, Bahnschrift, sans-serif`;
  penna.fillText(scritta, centro, centro + lato * .19);
}

/** Testo che gira attorno all'origine della penna. */
export function scrittaInCerchio(penna, testo, raggio, giro, colore) {
  penna.font = '600 8px Orbitron, Bahnschrift, sans-serif';
  penna.fillStyle = colore;
  penna.textAlign = 'center';
  const GIRO = Math.PI * 2, quante = Math.max(1, Math.round(raggio * GIRO / (testo.length * 12))) * testo.length;
  for (let i = 0; i < quante; i++) {
    const angolo = giro + i / quante * GIRO;
    penna.save();
    penna.translate(Math.cos(angolo) * raggio, Math.sin(angolo) * raggio);
    penna.rotate(angolo + Math.PI / 2);
    penna.fillText(testo[i % testo.length], 0, 0);
    penna.restore();
  }
}

export const righe = coppie => coppie.map(([nome, valore]) => `<div class="riga"><span>${perHtml(nome)}</span><span>${perHtml(valore)}</span></div>`).join('');
