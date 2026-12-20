// How the map is being looked at: camera, selection, filters, and the forces that lay the nodes out in space.

const CAMERA_DISTANCE = 700;
const FORCE_RADIUS = 500;
const AXES = ['x', 'y', 'z'];

export class View {
  rotate = true;
  folders = true;
  neighborsOnly = false;
  hiddenSectors = new Set();
  highlighted = null;
  selected = null;
  selectedAt = 0;
  hovered = null;
  ripples = [];
  yaw = .4;
  pitch = -.25;
  zoom = .15;
  targetZoom = 1;
  #overviewZoom;
  center = {x: 0, y: 0, z: 0};
  targetCenter = {x: 0, y: 0, z: 0};
  #heat = 1;
  #timeline = null;

  constructor(graph) {
    this.graph = graph;
    this.#overviewZoom = this.targetZoom = Math.max(1, Math.min(1.8, 2 - graph.nodes.length / 60));   // small vaults are viewed from closer
    const maxDegree = Math.max(1, ...graph.notes.map(n => n.degree));
    for (const n of graph.nodes) {
      const home = n.kind === 'home', folder = n.kind === 'folder';
      n.radius = home ? 13 : folder ? (n.depth === 1 ? 7 : 4.5) : 2.6 + 6 * Math.sqrt(n.degree / maxDegree);
      n.important = home || (folder && n.depth === 1) || n.degree >= maxDegree * .4;
      n.phase = Math.random() * Math.PI * 2;
      n.bornAt = Infinity;
      n.appear = 0;
      const angle = graph.sectors.indexOf(n.sector) / graph.sectors.length * Math.PI * 2, distance = home ? 0 : 160 + Math.random() * 90;
      const jitter = () => (Math.random() - .5) * 60;
      Object.assign(n, {x: Math.cos(angle) * distance + jitter(), y: jitter() * 2, z: Math.sin(angle) * distance + jitter(), vx: 0, vy: 0, vz: 0});
    }
  }

  // ---- what is visible ----

  #isActive(n) { return !this.hiddenSectors.has(n.sector) && (this.folders || n.kind !== 'folder'); }
  isVisible(n) { return this.#isActive(n) && n.appear > .01 && n.scale > 0; }
  isEdgeVisible({from, to, kind}) { return this.isVisible(from) && this.isVisible(to) && (kind === 'link' || this.folders); }
  neighborhood(n) { return new Set([n, ...n.outgoing, ...n.incoming, ...this.folders ? n.neighbors : []]); }

  select(node, time) {
    this.selected = node;
    this.selectedAt = time;
    if (!node) { this.neighborsOnly = false; return; }
    this.hiddenSectors.delete(node.sector);
    if (node.kind === 'folder') this.folders = true;
    this.targetCenter = node;
    this.targetZoom = Math.max(this.targetZoom, 1.5);
    this.ripples.push({node, at: time, color: '#ffc65c'});
  }

  overview() {
    this.selected = this.highlighted = null;
    this.neighborsOnly = false;
    this.targetCenter = {x: 0, y: 0, z: 0};
    this.targetZoom = this.#overviewZoom;
  }

  zoomBy(factor) { this.targetZoom = Math.min(5, Math.max(.35, this.targetZoom * factor)); }

  orbit(dx, dy) {
    this.yaw += dx * .006;
    this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + dy * .006));
  }

  // ---- nodes appearing ----

  revealAll(time) {
    [...this.graph.nodes].sort((a, b) => b.radius - a.radius).forEach((n, i) => { n.bornAt = time + .3 + i * .02; });
  }

  get timelineRunning() { return !!this.#timeline; }

  /** Makes the notes reappear in order of creation; returns how many there are. */
  startTimeline(time) {
    const notes = [...this.graph.notes].sort((a, b) => a.created.localeCompare(b.created));
    for (const n of this.graph.nodes) { n.appear = 0; n.bornAt = Infinity; }
    this.#timeline = {notes, next: time + .3, every: Math.max(.05, 4.5 / notes.length), current: ''};
    return notes.length;
  }

  stopTimeline(time) {
    this.#timeline = null;
    for (const n of this.graph.nodes) n.bornAt = Math.min(n.bornAt, time);
  }

  get timelineDate() { return this.#timeline?.current.replace('T', ' · ') ?? ''; }

  #advanceTimeline(time) {
    const t = this.#timeline;
    if (!t || time < t.next) return;
    const note = t.notes.shift();
    if (!note) return this.stopTimeline(time);
    note.bornAt = time;
    for (const n of this.graph.nodes) if (n.kind === 'folder' && `${note.folder}/`.startsWith(n.path + '/')) n.bornAt = Math.min(n.bornAt, time);
    this.ripples.push({node: note, at: time, color: note.color});
    t.current = note.created;
    t.next = time + t.every;
    this.reheat(.3);
  }

  // ---- motion ----

  /** Restarts the force layout, for example when the visible nodes change. */
  reheat(amount = .6) { this.#heat = Math.max(this.#heat, amount); }

  step(time, dragging) {
    this.#advanceTimeline(time);
    this.#applyForces();
    if (this.rotate && !dragging) this.yaw += .0016;
    this.zoom += (this.targetZoom - this.zoom) * .05;
    for (const axis of AXES) this.center[axis] += (this.targetCenter[axis] - this.center[axis]) * .06;
    for (const n of this.graph.nodes) if (time > n.bornAt) n.appear = Math.min(1, n.appear + .04);
  }

  #applyForces() {
    const heat = this.#heat;
    if (heat < .003) return;
    const active = this.graph.nodes.filter(n => this.#isActive(n));
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const p = active[i], q = active[j], dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z, squared = dx * dx + dy * dy + dz * dz;
        if (squared > FORCE_RADIUS ** 2) continue;
        push(p, q, dx, dy, dz, 2400 * heat / Math.max(squared, 25) ** 1.5);   // repulsion
      }
    }
    for (const {from, to, kind} of this.graph.edges) {
      if (!this.#isActive(from) || !this.#isActive(to)) continue;
      const link = kind === 'link', restLength = link ? 85 : from.kind === 'folder' ? 95 : 42;
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, distance = Math.hypot(dx, dy, dz) || 1;
      push(from, to, dx, dy, dz, (distance - restLength) / distance * (link ? .012 : .045) * heat);   // springs
    }
    for (const n of active) {
      const gravity = (n.kind === 'home' ? .08 : .004) * heat;
      for (const axis of AXES) {
        n['v' + axis] = (n['v' + axis] - n[axis] * gravity) * .82;
        n[axis] += n['v' + axis];
      }
    }
    this.#heat *= .994;
  }

  // ---- from space to screen ----

  rotatePoint(x, y, z) {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const forward = x * sy + z * cy;
    return [x * cy - z * sy, y * cp - forward * sp, y * sp + forward * cp];
  }

  project(width, height) {
    for (const n of this.graph.nodes) {
      const [x, y, z] = this.rotatePoint(n.x - this.center.x, n.y - this.center.y, n.z - this.center.z), distance = z + CAMERA_DISTANCE;
      n.scale = distance > 40 ? CAMERA_DISTANCE / distance * this.zoom : 0;
      n.sx = width / 2 + x * n.scale;
      n.sy = height / 2 + y * n.scale;
      n.sz = z;
    }
  }

  nodeAt(x, y) {
    let nearest = null, minDistance = Infinity;
    for (const n of this.graph.nodes) {
      if (!this.isVisible(n)) continue;
      const distance = Math.hypot(n.sx - x, n.sy - y);
      if (distance < Math.max(10, n.radius * n.scale * 1.4) && distance < minDistance) { minDistance = distance; nearest = n; }
    }
    return nearest;
  }
}

function push(p, q, dx, dy, dz, force) {
  p.vx += dx * force; p.vy += dy * force; p.vz += dz * force;
  q.vx -= dx * force; q.vy -= dy * force; q.vz -= dz * force;
}
