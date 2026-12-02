// renderer.js — canvas drawing: sunset grass, asphalt circuit, kerbs,
// checkered start line, trees / tyre stacks / grandstand, skid marks,
// dust particles, cars, and the countdown start lights.

import { TRACK_WIDTH, sampleAt, sampleCount, curvatureAt, startLine } from './track.js';

// Deterministic pseudo-random helper so the scenery never changes between runs.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORLD = { minX: 300, minY: 250, maxX: 3600, maxY: 2200 };

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.skids = [];      // {x, y, angle, life}
    this.particles = [];  // {x, y, vx, vy, life, size, colour}
    this.background = this.paintBackground();
  }

  // --- Static scenery, painted once to an offscreen canvas -----------------
  paintBackground() {
    const off = document.createElement('canvas');
    off.width = WORLD.maxX - WORLD.minX;
    off.height = WORLD.maxY - WORLD.minY;
    const c = off.getContext('2d');
    const ox = -WORLD.minX;
    const oy = -WORLD.minY;
    const rng = mulberry32(20261202);

    // Sunset grass: warm green base with soft mown patches.
    c.fillStyle = '#4a7c33';
    c.fillRect(0, 0, off.width, off.height);
    for (let i = 0; i < 260; i++) {
      const x = rng() * off.width;
      const y = rng() * off.height;
      const r = 40 + rng() * 130;
      c.fillStyle = rng() > 0.5 ? 'rgba(90,140,60,0.25)' : 'rgba(52,96,38,0.28)';
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }

    // Asphalt: one thick stroke along the whole centerline.
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = '#3d3d46';
    c.lineWidth = TRACK_WIDTH;
    c.beginPath();
    for (let i = 0; i <= sampleCount(); i++) {
      const p = sampleAt(i);
      if (i === 0) c.moveTo(p[0] + ox, p[1] + oy); else c.lineTo(p[0] + ox, p[1] + oy);
    }
    c.stroke();
    // Asphalt texture: faint darker patches.
    c.strokeStyle = 'rgba(0,0,0,0.08)';
    c.lineWidth = TRACK_WIDTH - 14;
    c.beginPath();
    for (let i = 0; i <= sampleCount(); i++) {
      const p = sampleAt(i);
      if (i === 0) c.moveTo(p[0] + ox, p[1] + oy); else c.lineTo(p[0] + ox, p[1] + oy);
    }
    c.stroke();

    // Red/white kerbs on the corners (where curvature is high).
    const kerbHalf = TRACK_WIDTH / 2 + 7;
    for (let i = 0; i < sampleCount(); i += 2) {
      const curv = curvatureAt(i);
      if (Math.abs(curv) < 0.055) continue;
      const p = sampleAt(i);
      const q = sampleAt(i + 1);
      const ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
      const side = curv > 0 ? 1 : -1; // kerb on the inside of the corner
      const nx = -Math.sin(ang) * side;
      const ny = Math.cos(ang) * side;
      const seg = Math.floor(i / 6) % 2 === 0;
      c.fillStyle = seg ? '#e11d48' : '#f8fafc';
      c.save();
      c.translate(p[0] + ox + nx * kerbHalf, p[1] + oy + ny * kerbHalf);
      c.rotate(ang);
      c.fillRect(-14, -8, 28, 16);
      c.restore();
    }

    // Edge lines.
    for (const side of [-1, 1]) {
      c.strokeStyle = 'rgba(255,255,255,0.85)';
      c.lineWidth = 4;
      c.beginPath();
      for (let i = 0; i <= sampleCount(); i++) {
        const p = sampleAt(i);
        const q = sampleAt(i + 1);
        const ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
        const x = p[0] + ox + -Math.sin(ang) * side * (TRACK_WIDTH / 2 - 6);
        const y = p[1] + oy + Math.cos(ang) * side * (TRACK_WIDTH / 2 - 6);
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }

    // Checkered start/finish line across the straight.
    const s = startLine();
    c.save();
    c.translate(s.x + ox, s.y + oy);
    c.rotate(s.angle);
    const rows = 2; const cols = 8; const cell = TRACK_WIDTH / cols;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        c.fillStyle = (r + col) % 2 === 0 ? '#111' : '#fff';
        c.fillRect(-TRACK_WIDTH / 2 + col * cell, -10 + r * 10, cell, 10);
      }
    }
    c.restore();

    // Runoff areas: pale gravel outside the hairpin and the sweeper.
    c.fillStyle = 'rgba(214,196,160,0.5)';
    for (const [gx, gy, gr] of [[560, 1250, 150], [3250, 1450, 170], [700, 850, 120]]) {
      c.beginPath(); c.arc(gx + ox, gy + oy, gr, 0, Math.PI * 2); c.fill();
    }

    // Grandstand beside the main straight.
    c.save();
    c.translate(1600 + ox, 2150 + oy);
    c.fillStyle = '#334155';
    c.fillRect(-190, -10, 380, 60);
    c.fillStyle = '#f59e0b';
    for (let r = 0; r < 3; r++) c.fillRect(-180 + r * 4, -34 - r * 12, 360 - r * 8, 12);
    c.fillStyle = '#e2e8f0';
    for (let i = 0; i < 26; i++) {
      c.fillRect(-175 + i * 14, -30 - (i % 3) * 12, 7, 9);
    }
    c.restore();

    // Trees and tyre stacks scattered outside the track.
    const treeSpots = [];
    for (let i = 0; i < 90; i++) {
      const x = WORLD.minX + rng() * (WORLD.maxX - WORLD.minX);
      const y = WORLD.minY + rng() * (WORLD.maxY - WORLD.minY);
      treeSpots.push([x, y]);
    }
    for (const [x, y] of treeSpots) {
      // Skip anything too close to the asphalt.
      let nearTrack = false;
      for (let i = 0; i < sampleCount(); i += 24) {
        const p = sampleAt(i);
        if (Math.hypot(p[0] - x, p[1] - y) < TRACK_WIDTH / 2 + 55) { nearTrack = true; break; }
      }
      if (nearTrack) continue;
      const r = 16 + rng() * 14;
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.beginPath(); c.ellipse(x + ox + 6, y + oy + 8, r, r * 0.8, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = rng() > 0.5 ? '#2f6b2a' : '#3a7d33';
      c.beginPath(); c.arc(x + ox, y + oy, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.14)';
      c.beginPath(); c.arc(x + ox - r * 0.3, y + oy - r * 0.3, r * 0.5, 0, Math.PI * 2); c.fill();
    }
    // Tyre stacks marking the hairpin and sweeper entries.
    for (const [tx, ty] of [[640, 1080], [700, 1420], [3150, 1750], [3050, 800], [1250, 700]]) {
      for (let k = 0; k < 3; k++) {
        c.fillStyle = '#1f2937';
        c.beginPath(); c.arc(tx + ox + k * 4, ty + oy + k * 26, 15, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#4b5563';
        c.beginPath(); c.arc(tx + ox + k * 4, ty + oy + k * 26, 7, 0, Math.PI * 2); c.fill();
      }
    }
    return off;
  }

  addSkid(x, y, angle) {
    this.skids.push({ x, y, angle, life: 1 });
    if (this.skids.length > 900) this.skids.splice(0, this.skids.length - 900);
  }

  addDust(x, y, count, colour = 'rgba(210,190,150,0.55)') {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 20 + Math.random() * 70;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.5 + Math.random() * 0.5, size: 3 + Math.random() * 6, colour,
      });
    }
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
  }

  update(dt) {
    for (const s of this.skids) s.life -= dt * 0.12;
    this.skids = this.skids.filter((s) => s.life > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  drawCar(car, isPlayer) {
    const c = this.ctx;
    c.save();
    c.translate(car.x, car.y);
    c.rotate(car.angle);
    // Shadow.
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath(); c.roundRect(-20, -11, 44, 26, 7); c.fill();
    // Body.
    c.fillStyle = car.colour;
    c.beginPath(); c.roundRect(-22, -13, 46, 26, 8); c.fill();
    // Nose + rear wing.
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.fillRect(16, -13, 6, 26);
    c.fillStyle = '#111827';
    c.fillRect(-26, -15, 5, 30);
    // Cockpit + helmet.
    c.fillStyle = '#0f172a';
    c.beginPath(); c.roundRect(-6, -8, 14, 16, 4); c.fill();
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(2, 0, 4.5, 0, Math.PI * 2); c.fill();
    // Wheels.
    c.fillStyle = '#111';
    for (const [wx, wy] of [[14, -14], [14, 10], [-14, -14], [-14, 10]]) {
      c.fillRect(wx, wy, 10, 5);
    }
    // Player marker.
    if (isPlayer) {
      c.fillStyle = '#f5b942';
      c.beginPath();
      c.moveTo(0, -26); c.lineTo(7, -36); c.lineTo(-7, -36); c.closePath(); c.fill();
    }
    c.restore();
  }

  // Start lights: 3 red lights then green on GO.
  drawStartLights(stage) {
    if (stage === 'go') return;
    const c = this.ctx;
    const cx = this.canvas.width / 2;
    const cy = 120;
    c.save();
    c.fillStyle = 'rgba(10,8,20,0.85)';
    c.beginPath(); c.roundRect(cx - 150, cy - 34, 300, 68, 12); c.fill();
    const lit = stage === '3' ? 1 : stage === '2' ? 2 : 3;
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i < lit ? '#ef4444' : '#3f3f46';
      c.beginPath(); c.arc(cx - 90 + i * 90, cy, 24, 0, Math.PI * 2); c.fill();
      if (i < lit) {
        c.fillStyle = 'rgba(239,68,68,0.35)';
        c.beginPath(); c.arc(cx - 90 + i * 90, cy, 32, 0, Math.PI * 2); c.fill();
      }
    }
    c.restore();
  }

  draw(state) {
    const c = this.ctx;
    const { player, cars, camera, countdownStage } = state;
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Camera: follow the player, zoom out slightly with speed.
    const zoom = camera.zoom;
    c.save();
    c.translate(this.canvas.width / 2, this.canvas.height / 2);
    c.scale(zoom, zoom);
    c.translate(-camera.x, -camera.y);

    // Sunset-tinted world background, then the painted circuit.
    c.fillStyle = '#557d38';
    c.fillRect(WORLD.minX - 400, WORLD.minY - 400, WORLD.maxX - WORLD.minX + 800, WORLD.maxY - WORLD.minY + 800);
    c.drawImage(this.background, WORLD.minX, WORLD.minY);

    // Skid marks.
    for (const s of this.skids) {
      c.save();
      c.translate(s.x, s.y);
      c.rotate(s.angle);
      c.fillStyle = `rgba(15,15,20,${0.5 * s.life})`;
      c.fillRect(-9, -3, 18, 6);
      c.restore();
    }
    // Dust particles.
    for (const p of this.particles) {
      c.globalAlpha = Math.max(0, p.life);
      c.fillStyle = p.colour;
      c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;

    // Speed lines when the player is flat out.
    const speed = Math.abs(player.speed);
    if (speed > 480) {
      c.strokeStyle = 'rgba(255,255,255,0.28)';
      c.lineWidth = 2 / zoom;
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 240 + Math.random() * 260;
        const x = player.x + Math.cos(a) * r;
        const y = player.y + Math.sin(a) * r;
        const len = 26 + (speed - 480) * 0.25;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + Math.cos(player.angle) * len, y + Math.sin(player.angle) * len);
        c.stroke();
      }
    }

    // Cars, sorted so the player is drawn last (on top).
    const ordered = [...cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of ordered) this.drawCar(car, car.isPlayer);

    c.restore();

    // Countdown lights overlay (screen space).
    if (countdownStage && countdownStage !== 'go') this.drawStartLights(countdownStage);
  }
}
