// Come si sta guardando la mappa: inquadratura, selezione, filtri e forze che dispongono i nodi nello spazio.

const DISTANZA = 700;
const RAGGIO_FORZE = 500;
const ASSI = ['x', 'y', 'z'];

export class Vista {
  ruota = true;
  cartelle = true;
  soloVicini = false;
  nascosti = new Set();
  evidenziati = null;
  scelto = null;
  sceltoDa = 0;
  sotto = null;
  onde = [];
  giro = .4;
  inclinazione = -.25;
  zoom = .15;
  zoomVoluto = 1;
  #zoomTutto;
  centro = {x: 0, y: 0, z: 0};
  centroVoluto = {x: 0, y: 0, z: 0};
  #calore = 1;
  #cronologia = null;

  constructor(grafo) {
    this.grafo = grafo;
    this.#zoomTutto = this.zoomVoluto = Math.max(1, Math.min(1.8, 2 - grafo.nodi.length / 60));   // poche note si guardano più da vicino
    const massimo = Math.max(1, ...grafo.note.map(n => n.grado));
    for (const n of grafo.nodi) {
      const principale = n.genere === 'home', cartella = n.genere === 'cartella';
      n.raggio = principale ? 13 : cartella ? (n.livello === 1 ? 7 : 4.5) : 2.6 + 6 * Math.sqrt(n.grado / massimo);
      n.importante = principale || (cartella && n.livello === 1) || n.grado >= massimo * .4;
      n.fase = Math.random() * Math.PI * 2;
      n.nasce = Infinity;
      n.comparsa = 0;
      const angolo = grafo.settori.indexOf(n.settore) / grafo.settori.length * Math.PI * 2, lontano = principale ? 0 : 160 + Math.random() * 90;
      const caso = () => (Math.random() - .5) * 60;
      Object.assign(n, {x: Math.cos(angolo) * lontano + caso(), y: caso() * 2, z: Math.sin(angolo) * lontano + caso(), vx: 0, vy: 0, vz: 0});
    }
  }

  // ---- cosa si vede ----

  #attivo(n) { return !this.nascosti.has(n.settore) && (this.cartelle || n.genere !== 'cartella'); }
  visibile(n) { return this.#attivo(n) && n.comparsa > .01 && n.scala > 0; }
  arcoVisibile({da, a, tipo}) { return this.visibile(da) && this.visibile(a) && (tipo === 'link' || this.cartelle); }
  vicini(n) { return new Set([n, ...n.uscita, ...n.entrata, ...this.cartelle ? n.vicini : []]); }

  scegli(nodo, tempo) {
    this.scelto = nodo;
    this.sceltoDa = tempo;
    if (!nodo) { this.soloVicini = false; return; }
    this.nascosti.delete(nodo.settore);
    if (nodo.genere === 'cartella') this.cartelle = true;
    this.centroVoluto = nodo;
    this.zoomVoluto = Math.max(this.zoomVoluto, 1.5);
    this.onde.push({nodo, da: tempo, colore: '#ffc65c'});
  }

  panoramica() {
    this.scelto = this.evidenziati = null;
    this.soloVicini = false;
    this.centroVoluto = {x: 0, y: 0, z: 0};
    this.zoomVoluto = this.#zoomTutto;
  }

  avvicina(quanto) { this.zoomVoluto = Math.min(5, Math.max(.35, this.zoomVoluto * quanto)); }

  gira(dx, dy) {
    this.giro += dx * .006;
    this.inclinazione = Math.max(-1.4, Math.min(1.4, this.inclinazione + dy * .006));
  }

  // ---- comparsa dei nodi ----

  comparsa(tempo) {
    [...this.grafo.nodi].sort((a, b) => b.raggio - a.raggio).forEach((n, i) => { n.nasce = tempo + .3 + i * .02; });
  }

  get cronologiaAttiva() { return !!this.#cronologia; }

  /** Fa ricomparire le note in ordine di creazione; restituisce quante sono. */
  avviaCronologia(tempo) {
    const note = [...this.grafo.note].sort((a, b) => a.creata.localeCompare(b.creata));
    for (const n of this.grafo.nodi) { n.comparsa = 0; n.nasce = Infinity; }
    this.#cronologia = {note, prossima: tempo + .3, ogni: Math.max(.05, 4.5 / note.length), ultima: ''};
    return note.length;
  }

  fermaCronologia(tempo) {
    this.#cronologia = null;
    for (const n of this.grafo.nodi) n.nasce = Math.min(n.nasce, tempo);
  }

  get dataCronologia() { return this.#cronologia?.ultima.replace('T', ' · ') ?? ''; }

  #avanzaCronologia(tempo) {
    const c = this.#cronologia;
    if (!c || tempo < c.prossima) return;
    const nota = c.note.shift();
    if (!nota) return this.fermaCronologia(tempo);
    nota.nasce = tempo;
    for (const n of this.grafo.nodi) if (n.genere === 'cartella' && `${nota.cartella}/`.startsWith(n.percorso + '/')) n.nasce = Math.min(n.nasce, tempo);
    this.onde.push({nodo: nota, da: tempo, colore: nota.colore});
    c.ultima = nota.creata;
    c.prossima = tempo + c.ogni;
    this.scalda(.3);
  }

  // ---- movimento ----

  /** Rimette in moto le forze, per esempio quando cambiano i nodi visibili. */
  scalda(quanto = .6) { this.#calore = Math.max(this.#calore, quanto); }

  passo(tempo, fermo) {
    this.#avanzaCronologia(tempo);
    this.#forze();
    if (this.ruota && !fermo) this.giro += .0016;
    this.zoom += (this.zoomVoluto - this.zoom) * .05;
    for (const asse of ASSI) this.centro[asse] += (this.centroVoluto[asse] - this.centro[asse]) * .06;
    for (const n of this.grafo.nodi) if (tempo > n.nasce) n.comparsa = Math.min(1, n.comparsa + .04);
  }

  #forze() {
    const calore = this.#calore;
    if (calore < .003) return;
    const attivi = this.grafo.nodi.filter(n => this.#attivo(n));
    for (let i = 0; i < attivi.length; i++) {
      for (let j = i + 1; j < attivi.length; j++) {
        const p = attivi[i], q = attivi[j], dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z, quadrato = dx * dx + dy * dy + dz * dz;
        if (quadrato > RAGGIO_FORZE ** 2) continue;
        spingi(p, q, dx, dy, dz, 2400 * calore / Math.max(quadrato, 25) ** 1.5);
      }
    }
    for (const {da, a, tipo} of this.grafo.archi) {
      if (!this.#attivo(da) || !this.#attivo(a)) continue;
      const link = tipo === 'link', riposo = link ? 85 : da.genere === 'cartella' ? 95 : 42;
      const dx = a.x - da.x, dy = a.y - da.y, dz = a.z - da.z, distanza = Math.hypot(dx, dy, dz) || 1;
      spingi(da, a, dx, dy, dz, (distanza - riposo) / distanza * (link ? .012 : .045) * calore);
    }
    for (const n of attivi) {
      const richiamo = (n.genere === 'home' ? .08 : .004) * calore;
      for (const asse of ASSI) {
        n['v' + asse] = (n['v' + asse] - n[asse] * richiamo) * .82;
        n[asse] += n['v' + asse];
      }
    }
    this.#calore *= .994;
  }

  // ---- dallo spazio allo schermo ----

  orienta(x, y, z) {
    const cg = Math.cos(this.giro), sg = Math.sin(this.giro), ci = Math.cos(this.inclinazione), si = Math.sin(this.inclinazione);
    const fondo = x * sg + z * cg;
    return [x * cg - z * sg, y * ci - fondo * si, y * si + fondo * ci];
  }

  proietta(larghezza, altezza) {
    for (const n of this.grafo.nodi) {
      const [x, y, z] = this.orienta(n.x - this.centro.x, n.y - this.centro.y, n.z - this.centro.z), profondita = z + DISTANZA;
      n.scala = profondita > 40 ? DISTANZA / profondita * this.zoom : 0;
      n.sx = larghezza / 2 + x * n.scala;
      n.sy = altezza / 2 + y * n.scala;
      n.fondo = z;
    }
  }

  nodoIn(x, y) {
    let vicino = null, minima = Infinity;
    for (const n of this.grafo.nodi) {
      if (!this.visibile(n)) continue;
      const distanza = Math.hypot(n.sx - x, n.sy - y);
      if (distanza < Math.max(10, n.raggio * n.scala * 1.4) && distanza < minima) { minima = distanza; vicino = n; }
    }
    return vicino;
  }
}

function spingi(p, q, dx, dy, dz, forza) {
  p.vx += dx * forza; p.vy += dy * forza; p.vz += dz * forza;
  q.vx -= dx * forza; q.vy -= dy * forza; q.vz -= dz * forza;
}
