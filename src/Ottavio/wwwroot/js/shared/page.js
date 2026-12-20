// Small DOM and canvas helpers shared by both pages.
import {escapeHtml} from './text.js';

export const $ = selector => document.querySelector(selector);

/** Writes text a little at a time, like a terminal. */
export function typeInto(element, text, everyMs = 14) {
  clearInterval(element.typing);
  element.textContent = '';
  let shown = 0;
  element.typing = setInterval(() => {
    element.textContent = text.slice(0, shown += 2);
    if (shown >= text.length) clearInterval(element.typing);
  }, everyMs);
}

/** This page's preferences, kept in the browser. */
export function loadPreferences(workspace, defaults) {
  const key = 'ottavio.' + workspace;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) ?? {}; } catch { /* unreadable: start from the defaults */ }
  const values = {...defaults, ...saved};
  return Object.defineProperty(values, 'save', {value: () => localStorage.setItem(key, JSON.stringify(values))});
}

/** Sizes a canvas for the screen's pixel density and returns its 2D context. */
export function fitCanvas(canvas, width, height) {
  const density = Math.min(2, devicePixelRatio || 1), ctx = canvas.getContext('2d');
  canvas.width = width * density;
  canvas.height = height * density;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  ctx.setTransform(density, 0, 0, density, 0, 0);
  return ctx;
}

export function hexagon(ctx, x, y, radius, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) ctx.lineTo(x + radius * Math.cos(Math.PI / 3 * i + rotation), y + radius * Math.sin(Math.PI / 3 * i + rotation));
  ctx.closePath();
}

/** At least 1×1: a window that opens minimised has no size yet, and drawing a 0×0 canvas throws. */
export function offscreenCanvas(width, height) {
  const canvas = Object.assign(document.createElement('canvas'), {width: Math.max(1, width), height: Math.max(1, height)});
  return [canvas, canvas.getContext('2d')];
}

/** Honeycomb texture for the background. */
export function honeycomb(width, height, rgb) {
  const [canvas, ctx] = offscreenCanvas(width, height), side = 26, step = side * Math.sqrt(3);
  ctx.strokeStyle = `rgba(${rgb},.045)`;
  for (let y = -step; y < height + step; y += step) {
    for (let x = -side * 3, column = 0; x < width + side * 3; x += side * 1.5, column++) {
      hexagon(ctx, x, y + (column % 2) * step / 2, side * .55);
      ctx.stroke();
    }
  }
  return canvas;
}

/** Three-quarter ring gauge with the percentage in the middle. */
export function gauge(ctx, size, percent, color, time, label = '') {
  const center = size / 2, start = .75 * Math.PI;
  const arc = (radius, from, to) => { ctx.beginPath(); ctx.arc(center, center, radius, from, to); ctx.stroke(); };
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = color;
  ctx.lineWidth = size * .065;
  ctx.globalAlpha = .14;
  arc(size * .38, start, 2.25 * Math.PI);
  ctx.globalAlpha = 1;
  Object.assign(ctx, {shadowColor: color, shadowBlur: 10});
  arc(size * .38, start, start + 1.5 * Math.PI * percent / 100);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,198,92,.6)';
  arc(size * .29, time, time + 1.2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${size * .17}px Orbitron, Bahnschrift, sans-serif`;
  ctx.fillText(Math.round(percent) + '%', center, center + size * .05);
  ctx.font = `500 ${size * .077}px Orbitron, Bahnschrift, sans-serif`;
  ctx.fillText(label, center, center + size * .19);
}

/** Text running in a circle around the context's origin. */
export function circularText(ctx, text, radius, rotation, color) {
  ctx.font = '600 8px Orbitron, Bahnschrift, sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  const TURN = Math.PI * 2, count = Math.max(1, Math.round(radius * TURN / (text.length * 12))) * text.length;
  for (let i = 0; i < count; i++) {
    const angle = rotation + i / count * TURN;
    ctx.save();
    ctx.translate(Math.cos(angle) * radius, Math.sin(angle) * radius);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillText(text[i % text.length], 0, 0);
    ctx.restore();
  }
}

export const rows = pairs => pairs.map(([name, value]) => `<div class="row"><span>${escapeHtml(name)}</span><span>${escapeHtml(value)}</span></div>`).join('');
