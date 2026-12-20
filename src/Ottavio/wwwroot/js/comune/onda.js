// Le barre attorno al cuore della pagina: seguono la voce, il microfono o il lavoro in corso.

const COLORI = {parla: '255,198,92', lavora: '255,140,70', pensa: '176,140,255', ascolta: '0,229,255'};

export const statoDi = a => a.parlato.parla ? 'parla' : a.lavora ? 'lavora' : a.pensa ? 'pensa' : a.ascolto.attivo ? 'ascolta' : 'riposa';

export const coloreDi = (assistente, aRiposo) => COLORI[statoDi(assistente)] ?? aRiposo;

/** Altezza della barra i, da 0 a circa 1. */
function altezza(stato, i, tempo, ampiezza, bande) {
  switch (stato) {
    case 'parla': return ampiezza * (.35 + .65 * Math.abs(Math.sin(tempo * 9 + i * 1.7) * Math.cos(tempo * 5 + i * .6)));
    case 'lavora': return .3 + .35 * Math.max(0, Math.sin(tempo * 8 - i * .3));
    case 'pensa': return .2 + .3 * Math.max(0, Math.sin(tempo * 6 - i * .45));
    case 'ascolta': return bande ? bande[i % 24 + 2] / 255 : .15 + .1 * Math.sin(tempo * 4 + i);
    default: return .05 + .04 * Math.sin(tempo * 1.5 + i * .5);
  }
}

/** Disegna le barre in cerchio attorno all'origine della penna. */
export function disegnaOnda(penna, assistente, {tempo, quante, raggio, lunghezza, colore}) {
  const stato = statoDi(assistente), bande = stato === 'ascolta' ? assistente.ascolto.bande() : null;
  penna.lineWidth = 2;
  for (let i = 0; i < quante; i++) {
    const angolo = i / quante * Math.PI * 2 - Math.PI / 2, cos = Math.cos(angolo), sin = Math.sin(angolo);
    const valore = altezza(stato, i, tempo, assistente.parlato.ampiezza, bande), fine = raggio + 3 + valore * lunghezza;
    penna.strokeStyle = `rgba(${colore},${.35 + valore * .65})`;
    penna.beginPath();
    penna.moveTo(cos * raggio, sin * raggio);
    penna.lineTo(cos * fine, sin * fine);
    penna.stroke();
  }
}
