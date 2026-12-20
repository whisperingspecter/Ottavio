// Draws the map: sky, dial, links, pulses and nodes.
import {$, circularText, fitCanvas, hexagon, honeycomb, offscreenCanvas} from '../shared/page.js';
import {KIND_LABELS} from './graph.js';

const TURN = Math.PI * 2;
const GOLD = '#ffc65c', CYAN = '#00e5ff';
const RING_TEXT = ' OTTAVIO · LE SUE NOTE, IN ORDINE · ';
const DISPLAY_FONT = 'Orbitron, Bahnschrift, sans-serif', TEXT_FONT = 'Rajdhani, Segoe UI, sans-serif';

const STARS = Array.from({length: 900}, () => {
  const height = Math.random() * 2 - 1, angle = Math.random() * TURN, radius = 1800 + Math.random() * 1800, flat = Math.sqrt(1 - height ** 2);
  return {x: radius * flat * Math.cos(angle), y: radius * height, z: radius * flat * Math.sin(angle), size: Math.random() * 1.4 + .3, phase: Math.random() * TURN, color: Math.random() < .12 ? '#ffd9a0' : '#bff6ff'};
});

const glows = new Map();
function glow(color) {
  if (!glows.has(color)) {
    const [canvas, ctx] = offscreenCanvas(64, 64), gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [stop, alpha] of [[0, 'ff'], [.22, 'aa'], [.5, '22'], [1, '00']]) gradient.addColorStop(stop, color + alpha);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    glows.set(color, canvas);
  }
  return glows.get(color);
}

/** A quadratic curve between two projected nodes, as [x0, y0, cx, cy, x1, y1]. */
const curve = (from, to, bend) => [from.sx, from.sy, (from.sx + to.sx) / 2 - (to.sy - from.sy) * bend, (from.sy + to.sy) / 2 + (to.sx - from.sx) * bend, to.sx, to.sy];
const reversed = ([x0, y0, x1, y1, x2, y2]) => [x2, y2, x1, y1, x0, y0];
const pointAt = ([x0, y0, x1, y1, x2, y2], t) => {
  const u = 1 - t;
  return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2];
};
/** Only the first part of the curve, up to t. */
const firstPart = (c, t) => [c[0], c[1], c[0] + (c[2] - c[0]) * t, c[1] + (c[3] - c[1]) * t, ...pointAt(c, t)];
const clamp = (value, min) => Math.max(min, Math.min(1, value));

export class Renderer {
  #pulses = [];

  constructor(view) {
    this.view = view;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.width = innerWidth;
    this.height = innerHeight;
    this.sky = fitCanvas($('#sky'), innerWidth, innerHeight);
    this.ctx = fitCanvas($('#map'), innerWidth, innerHeight);
    this.background = honeycomb(innerWidth, innerHeight, '0,229,255');
  }

  /** voice: how loudly Ottavio is speaking, 0 to 1. */
  frame(time, voice) {
    const {view, ctx} = this;
    view.project(this.width, this.height);
    this.#drawSky();
    ctx.clearRect(0, 0, this.width, this.height);
    this.#drawDial(time, voice);
    const around = view.selected && view.neighborhood(view.selected);
    const nodes = view.graph.nodes.filter(n => view.isVisible(n) && !(view.neighborsOnly && around && !around.has(n))).sort((a, b) => b.sz - a.sz);
    const dimmed = n => (around && !around.has(n)) || (view.highlighted && !view.highlighted.has(n));
    ctx.globalCompositeOperation = 'lighter';
    this.#drawEdges(time);
    this.#drawPulses(voice);
    for (const n of nodes) this.#drawNode(n, time, (dimmed(n) ? .28 : 1) * clamp(1 - n.sz / 900, .25));
    this.#drawRipples(time);
    ctx.globalCompositeOperation = 'source-over';
    for (const n of nodes) this.#drawLabel(n, around, dimmed(n));
    ctx.globalAlpha = 1;
    if (view.selected?.scale) this.#drawSelection(view.selected, time);
  }

  #arc(radius, from, to, color, lineWidth = 1, x = 0, y = 0) {
    const {ctx} = this;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.arc(x, y, radius, from, to);
    ctx.stroke();
  }

  #drawSky() {
    const {sky, width, height} = this;
    sky.fillStyle = '#01050b';
    sky.fillRect(0, 0, width, height);
    sky.drawImage(this.background, 0, 0);
    for (const s of STARS) {
      const [x, y, z] = this.view.rotatePoint(s.x, s.y, s.z), depth = z + 2600;
      if (depth < 200) continue;
      const scale = 1300 / depth, side = s.size * Math.min(1.6, scale * 1.4);
      s.phase += .03;
      sky.globalAlpha = (.55 + .25 * Math.sin(s.phase)) * Math.min(1, scale * 1.5);
      sky.fillStyle = s.color;
      sky.fillRect(width / 2 + x * scale, height / 2 + y * scale, side, side);
    }
    sky.globalAlpha = 1;
  }

  #drawDial(time, voice) {
    const {ctx} = this, radius = Math.min(this.width, this.height) * .44, light = voice * .4;
    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    for (let i = 0; i < 48; i++) {
      const start = time * .06 + i / 48 * TURN;
      if (i % 7 !== 3) this.#arc(radius * 1.1, start, start + .1, `rgba(0,229,255,${.16 + light})`, 3);
    }
    for (let i = 0; i < 4; i++) this.#arc(radius, time * .15 + i * TURN / 4, time * .15 + i * TURN / 4 + .9, `rgba(0,229,255,${.25 + light})`, 2);
    for (let i = 0; i < 3; i++) this.#arc(radius * .9, -time * .25 + i * TURN / 3, -time * .25 + i * TURN / 3 + .35, 'rgba(255,198,92,.3)', 1.5);
    this.#arc(radius * .78, 0, TURN, 'rgba(0,229,255,.05)');
    ctx.strokeStyle = 'rgba(0,229,255,.2)';
    for (let i = 0; i < 120; i++) {
      const angle = i / 120 * TURN - time * .05, from = radius * 1.03, to = from + (i % 10 ? 4 : 11);
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * from, Math.sin(angle) * from);
      ctx.lineTo(Math.cos(angle) * to, Math.sin(angle) * to);
      ctx.stroke();
    }
    circularText(ctx, RING_TEXT, radius * 1.17, time * .035, 'rgba(0,229,255,.38)');
    ctx.restore();
  }

  #drawEdges(time) {
    const {ctx, view} = this, {selected, highlighted} = view, growth = Math.min(1, (time - view.selectedAt) * 1.6);
    for (const edge of view.graph.edges) {
      if (!view.isEdgeVisible(edge)) continue;
      const {from, to, kind} = edge, link = kind === 'link', touchesSelected = selected && (from === selected || to === selected);
      if (view.neighborsOnly && selected && !touchesSelected) continue;
      let strength = (link ? .38 : .12) * clamp(1 - (from.sz + to.sz) / 1400, .15) * Math.min(from.appear, to.appear);
      if (selected) strength = touchesSelected ? .95 : strength * .22;
      if (highlighted && !highlighted.has(from) && !highlighted.has(to)) strength *= .3;
      let line = curve(from, to, link ? .14 : 0);
      ctx.lineWidth = touchesSelected ? 1.8 : link ? 1 : .7;
      ctx.setLineDash(link || touchesSelected ? [] : [3, 4]);
      if (touchesSelected) {   // the link grows out of the selected note
        line = firstPart(to === selected ? reversed(line) : line, growth);
        ctx.strokeStyle = GOLD;
      } else if (link) {
        const gradient = ctx.createLinearGradient(from.sx, from.sy, to.sx, to.sy);
        gradient.addColorStop(0, from.color);
        gradient.addColorStop(1, to.color);
        ctx.strokeStyle = gradient;
      } else ctx.strokeStyle = CYAN;
      ctx.globalAlpha = strength;
      ctx.beginPath();
      ctx.moveTo(line[0], line[1]);
      ctx.quadraticCurveTo(...line.slice(2));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /** Bright dots with a trail, running along the links. */
  #drawPulses(voice) {
    const {ctx, view} = this, {selected} = view, links = view.graph.edges.filter(e => e.kind === 'link' && view.isEdgeVisible(e));
    const spawn = (among, speed, hot) => {
      const edge = among[Math.floor(Math.random() * among.length)];
      if (edge) this.#pulses.push({edge, t: 0, speed, hot, backwards: hot ? edge.to === selected : Math.random() < .5});
    };
    if (Math.random() < .35 + voice * .5) spawn(links, .006 + Math.random() * .012, false);
    if (selected && Math.random() < .5) spawn(links.filter(e => e.from === selected || e.to === selected), .018, true);
    this.#pulses = this.#pulses.filter(p => (p.t += p.speed) < 1 && view.isEdgeVisible(p.edge)).slice(-220);
    for (const {edge, t, hot, backwards} of this.#pulses) {
      const forward = curve(edge.from, edge.to, .14), line = backwards ? reversed(forward) : forward, light = Math.sin(t * Math.PI) * (selected && !hot ? .3 : 1);
      for (let trail = 0; trail < 5 && t > trail * .025; trail++) {
        const [x, y] = pointAt(line, t - trail * .025), side = (hot ? 15 : 10) * (1 - trail * .17);
        ctx.globalAlpha = light * (1 - trail * .2);
        ctx.drawImage(glow(hot ? GOLD : '#7df9ff'), x - side / 2, y - side / 2, side, side);
      }
    }
  }

  #drawNode(n, time, strength) {
    const {ctx} = this, radius = n.radius * n.scale * n.appear, halo = radius * (n.kind === 'home' ? 7 : 5.2) * (1 + .12 * Math.sin(time * 2 + n.phase));
    ctx.globalAlpha = strength * .8;
    ctx.drawImage(glow(n.color), n.sx - halo / 2, n.sy - halo / 2, halo, halo);
    ctx.globalAlpha = strength;
    if (n.kind === 'folder') {
      ctx.strokeStyle = n.color;
      ctx.lineWidth = 1.2;
      for (const [size, spin] of [[1.35, .5], [.75, -.9]]) { hexagon(ctx, n.sx, n.sy, radius * size, time * spin); ctx.stroke(); }
      return;
    }
    ctx.fillStyle = '#eaffff';
    ctx.beginPath();
    ctx.arc(n.sx, n.sy, Math.max(.9, radius * .45), 0, TURN);
    ctx.fill();
    if (n.kind === 'home') for (let i = 0; i < 3; i++) this.#arc(radius * (1.1 + i * .45), time * (i % 2 ? -1.1 : .7) + i, time * (i % 2 ? -1.1 : .7) + i + 3.6 - i * .6, 'rgba(255,198,92,.85)', 1.2, n.sx, n.sy);
    else if (n.degree >= 4 && radius > 2.5) {
      ctx.strokeStyle = n.color;
      ctx.lineWidth = .8;
      ctx.globalAlpha = strength * .5;
      ctx.beginPath();
      ctx.ellipse(n.sx, n.sy, radius * 1.9, radius * .8, n.phase, 0, TURN);
      ctx.stroke();
    }
  }

  #drawRipples(time) {
    const {ctx, view} = this;
    view.ripples = view.ripples.filter(r => time - r.at < 1.3);
    for (const {node, at, color} of view.ripples) {
      for (const delay of [0, .2]) {
        const progress = (time - at - delay) / 1.1;
        if (progress < 0 || progress > 1 || !node.scale) continue;
        ctx.globalAlpha = (1 - progress) * .8;
        this.#arc(node.radius * node.scale + progress * 110, 0, TURN, color, 2 * (1 - progress), node.sx, node.sy);
      }
    }
  }

  #drawLabel(n, around, dimmed) {
    const {ctx, view} = this, highlighted = view.highlighted?.has(n);
    if (!(n.important || n === view.hovered || around?.has(n) || highlighted || (view.zoom > 1.6 && n.scale > 1.1))) return;
    ctx.globalAlpha = (dimmed ? .25 : .92) * n.appear * clamp(1 - n.sz / 900, .3);
    ctx.font = n.important ? `600 10px ${DISPLAY_FONT}` : `500 12px ${TEXT_FONT}`;
    ctx.fillStyle = n.kind === 'home' || highlighted ? GOLD : n.kind === 'folder' ? n.color : '#cdf7ff';
    ctx.textAlign = 'center';
    ctx.fillText(n.kind === 'folder' ? n.title.toUpperCase() : n.title, n.sx, n.sy - n.radius * n.scale - 8);
  }

  /** Crosshair and caption around the selected note. */
  #drawSelection(n, time) {
    const {ctx} = this, entry = 1 - (1 - Math.min(1, (time - this.view.selectedAt) / .6)) ** 3, radius = n.radius * n.scale + 14 + (1 - entry) * 110;
    ctx.save();
    ctx.translate(n.sx, n.sy);
    ctx.globalAlpha = .4 + .6 * entry;
    for (let i = 0; i < 4; i++) this.#arc(radius, time * 1.4 + i * TURN / 4, time * 1.4 + i * TURN / 4 + .7, GOLD, 1.6);
    const onLeft = n.sx + radius + 250 > this.width, side = onLeft ? -1 : 1, x = side * (radius + 52), y = -radius - 40;
    ctx.strokeStyle = CYAN;
    ctx.beginPath();
    ctx.moveTo(side * radius * .7, -radius * .7);
    ctx.lineTo(x - side * 10, y);
    ctx.lineTo(x + side * 175, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,20,32,.6)';
    ctx.fillRect(onLeft ? x - 175 : x, y - 22, 175, 44);
    ctx.textAlign = onLeft ? 'right' : 'left';
    ctx.font = `600 11px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(n.title.toUpperCase().slice(0, 22), x, y - 7);
    ctx.font = `500 12px ${TEXT_FONT}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(`${KIND_LABELS[n.kind]} · ${n.kind === 'folder' ? `${this.view.graph.contentsOf(n).length} elementi` : `${n.degree} collegamenti`}`, x, y + 13);
    ctx.restore();
  }
}
