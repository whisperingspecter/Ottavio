// Le richieste al server locale. Ogni richiesta porta il codice che il server ha scritto nella pagina.

export class Server {
  #codice = document.querySelector('meta[name=codice]').content;

  constructor(ambito) { this.base = `/api/${ambito}/`; }

  async chiama(percorso, corpo, signal) {
    const risposta = await fetch(this.base + percorso, {
      method: corpo ? 'POST' : 'GET', cache: 'no-store', signal,
      headers: {'X-Ottavio-Codice': this.#codice, ...corpo && {'Content-Type': 'application/json'}},
      body: corpo && JSON.stringify(corpo),
    });
    if (!risposta.ok) throw new Error(`${percorso}: errore ${risposta.status}`);
    return risposta;
  }

  async json(percorso, corpo) { return (await this.chiama(percorso, corpo)).json(); }

  /** Per gli avvisi di cui non interessa l'esito. */
  avvisa(percorso, corpo = {}) { this.chiama(percorso, corpo).catch(() => {}); }

  /** Risposta di Claude: un evento JSON per riga, man mano che arriva. */
  async *eventi(percorso, corpo, signal) {
    const lettore = (await this.chiama(percorso, corpo, signal)).body.pipeThrough(new TextDecoderStream()).getReader();
    let resto = '';
    for (;;) {
      const {value, done} = await lettore.read();
      if (done) return;
      const righe = (resto + value).split('\n');
      resto = righe.pop();
      for (const riga of righe) if (riga.trim()) yield JSON.parse(riga);
    }
  }
}
