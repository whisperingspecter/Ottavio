// The bars around each page's centrepiece: they follow the voice, the microphone or the work in progress.

const COLORS = {speaking: '255,198,92', working: '255,140,70', thinking: '176,140,255', listening: '0,229,255'};

export const stateOf = a => a.speaker.speaking ? 'speaking' : a.working ? 'working' : a.thinking ? 'thinking' : a.listener.active ? 'listening' : 'idle';

export const colorOf = (assistant, idleColor) => COLORS[stateOf(assistant)] ?? idleColor;

/** Height of bar i, from 0 to about 1. */
function barHeight(state, i, time, amplitude, bands) {
  switch (state) {
    case 'speaking': return amplitude * (.35 + .65 * Math.abs(Math.sin(time * 9 + i * 1.7) * Math.cos(time * 5 + i * .6)));
    case 'working': return .3 + .35 * Math.max(0, Math.sin(time * 8 - i * .3));
    case 'thinking': return .2 + .3 * Math.max(0, Math.sin(time * 6 - i * .45));
    case 'listening': return bands ? bands[i % 24 + 2] / 255 : .15 + .1 * Math.sin(time * 4 + i);
    default: return .05 + .04 * Math.sin(time * 1.5 + i * .5);
  }
}

/** Draws the bars in a circle around the context's origin. */
export function drawWaveform(ctx, assistant, {time, count, radius, length, color}) {
  const state = stateOf(assistant), bands = state === 'listening' ? assistant.listener.bands() : null;
  ctx.lineWidth = 2;
  for (let i = 0; i < count; i++) {
    const angle = i / count * Math.PI * 2 - Math.PI / 2, cos = Math.cos(angle), sin = Math.sin(angle);
    const value = barHeight(state, i, time, assistant.speaker.amplitude, bands), end = radius + 3 + value * length;
    ctx.strokeStyle = `rgba(${color},${.35 + value * .65})`;
    ctx.beginPath();
    ctx.moveTo(cos * radius, sin * radius);
    ctx.lineTo(cos * end, sin * end);
    ctx.stroke();
  }
}
