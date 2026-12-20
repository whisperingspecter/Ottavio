// La risposta di Claude arriva a pezzetti: qui si ricompone in frasi intere, pronte da leggere,
// e si separano i comandi per la pagina, come [[OTTAVIO:mostra|Home]].
import {aMeta} from './lingue.js';

const COMANDO = /\[\[OTTAVIO:([a-z-]+)\|([^\]]*)\]\]/gi;

export function separaComandi(testo) {
  const comandi = [...testo.matchAll(COMANDO)].map(m => ({nome: m[1].toLowerCase(), valore: m[2].trim()}));
  return {testo: testo.replace(COMANDO, ' ').trim(), comandi};
}

export class Frasario {
  #attesa = '';

  /** Aggiunge un pezzetto e restituisce le frasi ormai complete, o una stringa vuota. */
  aggiungi(pezzo) {
    this.#attesa += pezzo;
    let taglio = 0;
    for (const {index} of this.#attesa.matchAll(/[.!?;:](?=\s)|\n/g)) {
      const prima = this.#attesa.slice(0, index + 1);
      const comandoAMeta = prima.lastIndexOf('[[') > prima.lastIndexOf(']]');
      if (!comandoAMeta && !aMeta(prima)) taglio = index + 1;
    }
    return this.#stacca(taglio);
  }

  /** Quello che resta, anche se la frase non è finita. */
  svuota() { return this.#stacca(this.#attesa.length); }

  #stacca(taglio) {
    const testo = this.#attesa.slice(0, taglio);
    this.#attesa = this.#attesa.slice(taglio);
    return testo;
  }
}
