// hud.js — DOM HUD (lap, position, speed, timer, best lap), the minimap,
// and the title / pause / results menus.

import { sampleAt, sampleCount, trackBounds, TOTAL_LAPS } from './track.js';

function fmtTime(ms) {
  if (ms == null || !isFinite(ms)) return '—';
  const total = Math.max(0, ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const frac = Math.floor(total % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(frac).padStart(3, '0')}`;
}

export class Hud {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      lap: document.getElementById('lap-value'),
      pos: document.getElementById('pos-value'),
      time: document.getElementById('race-time'),
      best: document.getElementById('best-lap'),
      speed: document.getElementById('speed-value'),
      minimap: document.getElementById('minimap'),
      countdown: document.getElementById('countdown'),
      toast: document.getElementById('toast'),
      title: document.getElementById('title-screen'),
      pause: document.getElementById('pause-screen'),
      results: document.getElementById('results-screen'),
      headline: document.getElementById('results-headline'),
      standings: document.querySelector('#standings tbody'),
    };
    this.mapCtx = this.el.minimap.getContext('2d');
    this.toastTimer = null;
    this.bounds = trackBounds();
  }

  showHud() { this.el.hud.classList.remove('hidden'); }
  hideHud() { this.el.hud.classList.add('hidden'); }

  showTitle() {
    this.el.title.classList.remove('hidden');
    this.el.pause.classList.add('hidden');
    this.el.results.classList.add('hidden');
    this.hideHud();
  }
  hideTitle() { this.el.title.classList.add('hidden'); }
  showPause() { this.el.pause.classList.remove('hidden'); }
  hidePause() { this.el.pause.classList.add('hidden'); }

  showResults(standings, playerName) {
    this.el.results.classList.remove('hidden');
    const winner = standings[0];
    const playerRow = standings.find((r) => r.name === playerName);
    const place = standings.indexOf(playerRow) + 1;
    this.el.headline.textContent =
      place === 1
        ? `🏆 ${playerName} WINS the Sunset Ridge Grand Prix!`
        : `${winner.name} wins — ${playerName} finishes P${place}.`;
    this.el.standings.innerHTML = standings.map((r, i) => {
      const cls = r.name === playerName ? ' class="winner"' : '';
      return `<tr${cls}><td>P${i + 1}</td><td>${r.name}</td><td>${fmtTime(r.bestLap)}</td><td>${fmtTime(r.total)}</td></tr>`;
    }).join('');
  }
  hideResults() { this.el.results.classList.add('hidden'); }

  update({ lap, position, totalCars, speedKmh, raceMs, bestLapMs }) {
    this.el.lap.textContent = `${Math.min(lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
    this.el.pos.textContent = `P${position}/${totalCars}`;
    this.el.speed.textContent = String(speedKmh);
    this.el.time.textContent = fmtTime(raceMs);
    this.el.best.textContent = `BEST ${fmtTime(bestLapMs)}`;
  }

  setCountdown(text) {
    this.el.countdown.textContent = text;
  }

  toast(text, ms = 1600) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), ms);
  }

  // Minimap: track outline + one dot per car, player dot in gold.
  drawMinimap(cars) {
    const c = this.mapCtx;
    const w = this.el.minimap.width;
    const h = this.el.minimap.height;
    const b = this.bounds;
    const pad = 12;
    const sx = (w - pad * 2) / (b.maxX - b.minX);
    const sy = (h - pad * 2) / (b.maxY - b.minY);
    const scale = Math.min(sx, sy);
    const ox = pad + ((w - pad * 2) - (b.maxX - b.minX) * scale) / 2;
    const oy = pad + ((h - pad * 2) - (b.maxY - b.minY) * scale) / 2;
    const mapX = (x) => ox + (x - b.minX) * scale;
    const mapY = (y) => oy + (y - b.minY) * scale;

    c.clearRect(0, 0, w, h);
    c.lineJoin = 'round';
    c.strokeStyle = '#8b8b96';
    c.lineWidth = 7;
    c.beginPath();
    for (let i = 0; i <= sampleCount(); i++) {
      const p = sampleAt(i);
      if (i === 0) c.moveTo(mapX(p[0]), mapY(p[1])); else c.lineTo(mapX(p[0]), mapY(p[1]));
    }
    c.stroke();
    c.strokeStyle = '#e5e7eb';
    c.lineWidth = 1.5;
    c.beginPath();
    for (let i = 0; i <= sampleCount(); i++) {
      const p = sampleAt(i);
      if (i === 0) c.moveTo(mapX(p[0]), mapY(p[1])); else c.lineTo(mapX(p[0]), mapY(p[1]));
    }
    c.stroke();

    for (const car of cars) {
      c.fillStyle = car.isPlayer ? '#f5b942' : car.colour;
      c.beginPath();
      c.arc(mapX(car.x), mapY(car.y), car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.6)';
      c.lineWidth = 1.5;
      c.stroke();
    }
  }
}

export { fmtTime };
