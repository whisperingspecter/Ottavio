// The dial in the middle of the PC page: a pocket watch with Ottavio's bow tie.
import {$, circularText, fitCanvas, honeycomb} from '../shared/page.js';
import {colorOf, drawWaveform} from '../shared/waveform.js';

const TURN = Math.PI * 2, BRASS = '235,180,95';
const DUST = Array.from({length: 140}, () => ({angle: Math.random() * TURN, radius: 120 + Math.random() * 500, speed: (Math.random() - .5) * .004, light: Math.random()}));

export class Dial {
  constructor() {
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.ctx = fitCanvas($('#dial'), innerWidth, innerHeight);
    this.background = honeycomb(innerWidth, innerHeight, BRASS);
    this.x = innerWidth / 2;
    this.y = innerHeight / 2 - 20;
    this.radius = Math.min(innerWidth * .3, innerHeight * .32);
  }

  /** True if the point is on the bow tie in the centre. */
  contains(x, y) { return Math.hypot(x - this.x, y - this.y) < this.radius * .5; }

  frame(time, assistant, entry) {
    const {ctx, radius} = this, color = colorOf(assistant, BRASS), {amplitude} = assistant.speaker;
    const arc = (r, from, to, stroke, lineWidth) => { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.beginPath(); ctx.arc(0, 0, r, from, to); ctx.stroke(); };
    ctx.fillStyle = '#070503';
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.drawImage(this.background, 0, 0);
    ctx.fillStyle = `rgb(${color})`;
    for (const d of DUST) {
      d.angle += d.speed * (1 + amplitude * 3 + (assistant.working ? 2 : 0));
      ctx.globalAlpha = .25 + d.light * .5;
      ctx.fillRect(this.x + Math.cos(d.angle) * d.radius, this.y + Math.sin(d.angle) * d.radius * .55, 1 + d.light * 1.5, 1 + d.light * 1.5);
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(entry, entry);

    // case and minute marks
    arc(radius * 1.12, 0, TURN, `rgba(${color},.18)`, 10);
    arc(radius * 1.12, time * .2, time * .2 + 1.1, `rgba(${color},.7)`, 3);
    arc(radius * 1.12, time * .2 + Math.PI, time * .2 + Math.PI + 1.1, `rgba(${color},.7)`, 3);
    for (let i = 0; i < 60; i++) {
      ctx.save();
      ctx.rotate(i / 60 * TURN);
      ctx.fillStyle = `rgba(${color},${i % 5 ? .3 : .8})`;
      ctx.fillRect(-1, -radius, i % 5 ? 1 : 3, i % 5 ? 7 : 16);
      ctx.restore();
    }
    circularText(ctx, ' OTTAVIO · AL SUO SERVIZIO · ', radius * 1.24, -time * .03, `rgba(${color},.5)`);

    // hands showing the real time
    const now = new Date(), seconds = now.getSeconds() + now.getMilliseconds() / 1000, minutes = now.getMinutes() + seconds / 60;
    for (const [fraction, from, to, lineWidth] of [[(now.getHours() % 12 + minutes / 60) / 12, .66, .78, 5], [minutes / 60, .66, .9, 3], [seconds / 60, .66, .95, 1]]) {
      ctx.save();
      ctx.rotate(fraction * TURN);
      ctx.strokeStyle = `rgba(${color},.95)`;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(0, -radius * from);
      ctx.lineTo(0, -radius * to);
      ctx.stroke();
      ctx.restore();
    }

    drawWaveform(ctx, assistant, {time, count: 96, radius: radius * .46, length: radius * .18, color});
    arc(radius * .42, 0, TURN, `rgba(${color},.8)`, 2);
    this.#drawBowTie(radius * .3 * (1 + amplitude * .12), color);
    ctx.restore();
  }

  #drawBowTie(size, color) {
    const {ctx} = this;
    ctx.fillStyle = `rgba(${color},.9)`;
    ctx.shadowColor = `rgb(${color})`;
    ctx.shadowBlur = 24;
    for (const side of [1, -1]) {
      const x = fraction => side * size * fraction;
      ctx.beginPath();
      ctx.moveTo(x(.06), -size * .12);
      ctx.bezierCurveTo(x(.4), -size * .3, x(.7), -size * .5, x(.95), -size * .5);
      ctx.bezierCurveTo(x(1.1), -size * .2, x(1.1), size * .2, x(.95), size * .5);
      ctx.bezierCurveTo(x(.7), size * .5, x(.4), size * .3, x(.06), size * .12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff6e2';
    ctx.beginPath();
    ctx.ellipse(0, 0, size * .17, size * .2, 0, 0, TURN);
    ctx.fill();
  }
}
