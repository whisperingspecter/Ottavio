// Stato del computer nei riquadri di sinistra, con qualche avviso spontaneo.
import {$, adattaTela, indicatore, righe} from '../comune/pagina.js';
import {perHtml} from '../comune/testo.js';

const LATO = 100, LETTURE = 40, OGNI = 5000, TRA_UN_AVVISO_E_LALTRO = 20 * 60000;
const tinta = valore => valore > 85 ? '#ff5050' : valore > 60 ? '#ffc65c' : '#ebb45f';

export class Sistema {
  stato = null;
  noteInPrimoPiano = false;
  #mostrati = {cpu: 0, ram: 0};
  #storia = [];
  #avvisati = {};
  #sottoSforzo = 0;

  /** avvisa(testo) viene chiamata quando c'è qualcosa da segnalare. */
  constructor(server, avvisa) {
    Object.assign(this, {server, avvisa});
    this.cpu = adattaTela($('#cpu'), LATO, LATO);
    this.ram = adattaTela($('#ram'), LATO, LATO);
  }

  async apri() {
    setInterval(() => this.#leggi(true), OGNI);
    await this.#leggi(false);
  }

  async #leggi(conAvvisi) {
    let lettura;
    try { lettura = await this.server.json('sistema'); } catch { return; }   // ci pensa il controllo del collegamento
    const s = this.stato = lettura.stato;
    this.noteInPrimoPiano = lettura.noteInPrimoPiano;
    this.#storia = [...this.#storia, s.cpu].slice(-LETTURE);
    $('#nome-pc').textContent = s.nome;
    $('#dischi').innerHTML = s.dischi.map(d => `<div class="disco"><span>${perHtml(d.nome)}</span><span>${d.liberoGB} GB liberi</span><i style="width:${d.usato}%"></i></div>`).join('');
    $('#sistema').innerHTML = righe([['Sistema', s.windows], ['Memoria', s.ramGB + ' GB'], ['Acceso da', s.accesoDa], ['Rete', s.rete], ['Processi', s.processi],
      ...s.batteria === null ? [] : [['Batteria', `${s.batteria}%${s.inCarica ? ' · in carica' : ''}`]]]);
    $('#cpu-storia').innerHTML = this.#storia.map(v => `<i style="height:${Math.max(3, v)}%"></i>`).join('');
    if (conAvvisi) this.#controlla(s);
  }

  #controlla(s) {
    if (s.batteria !== null && !s.inCarica && s.batteria <= 15) this.#segnala('batteria', `Signore, la batteria è al ${s.batteria}%. Le suggerirei di collegare il caricatore.`);
    for (const d of s.dischi) if (d.liberoGB < 10) this.#segnala('disco ' + d.nome, `Signore, sul disco ${d.nome[0]} restano solo ${d.liberoGB} GB liberi. Se lo desidera, individuo cosa occupa più spazio.`);
    this.#sottoSforzo = s.cpu > 90 ? this.#sottoSforzo + 1 : 0;
    if (this.#sottoSforzo >= 6) this.#segnala('processore', 'Signore, il processore lavora oltre il 90% da mezzo minuto. Vuole che individui il responsabile?');
  }

  #segnala(tipo, testo) {
    if (Date.now() - (this.#avvisati[tipo] ?? 0) < TRA_UN_AVVISO_E_LALTRO) return;
    this.#avvisati[tipo] = Date.now();
    this.avvisa(testo);
  }

  fotogramma(tempo, entrata) {
    for (const nome of ['cpu', 'ram']) {
      this.#mostrati[nome] += ((this.stato?.[nome] ?? 0) - this.#mostrati[nome]) * .08;
      const valore = this.#mostrati[nome] * entrata;
      indicatore(this[nome], LATO, valore, tinta(valore), tempo, nome.toUpperCase());
    }
  }
}
