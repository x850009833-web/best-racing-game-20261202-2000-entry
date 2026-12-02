// game.js — main loop and race state machine:
// title → countdown → racing → finished, plus pause and restart.
// Also honours a harmless ?scene= param (title | grid | race | finish) that
// presets a deterministic state for screenshots; with no param the game
// starts on the normal title screen.

import { Car, MAX_SPEED } from './car.js';
import { makeOpponents } from './opponents.js';
import { Renderer } from './renderer.js';
import { Hud } from './hud.js';
import { SoundEngine } from './audio.js';
import { Input, bindButton } from './input.js';
import {
  TOTAL_LAPS, trackLength, nearestOnTrack, isOffTrack, gridSlot,
  makeRaceProgress, updateRaceProgress, pointAtDistance, distanceAlong,
} from './track.js';

const PLAYER_COLOURS = { teal: '#14b8a6', orange: '#f97316', violet: '#8b5cf6' };

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.renderer = new Renderer(this.canvas);
    this.hud = new Hud();
    this.sound = new SoundEngine();
    this.input = new Input();
    this.state = 'title'; // title | countdown | racing | paused | finished
    this.prevState = 'title';
    this.playerColour = PLAYER_COLOURS.teal;
    this.player = null;
    this.opponents = makeOpponents();
    this.progress = makeRaceProgress();
    this.raceMs = 0;
    this.lapStartMs = 0;
    this.bestLapMs = null;
    this.lapTimes = [];
    this.countdownT = 0;
    this.countdownStage = null;
    this.camera = { x: 1600, y: 1950, zoom: 0.62 };
    this.finishOrder = [];
    this.finishedCars = new Map(); // name -> { total, bestLap }
    this.lastTs = 0;
    this.raceResults = null;
    this.scene = new URLSearchParams(window.location.search).get('scene');

    this.input.onKeyDown = (code) => this.handleKey(code);
    bindButton('start-btn', () => this.startRace());
    bindButton('resume-btn', () => this.resume());
    bindButton('quit-btn', () => this.toTitle());
    bindButton('again-btn', () => this.startRace());
    document.querySelectorAll('.colour-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.colour-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        this.playerColour = PLAYER_COLOURS[btn.dataset.colour] || PLAYER_COLOURS.teal;
        if (this.player) this.player.colour = this.playerColour;
      });
    });

    this.setupScene();
    if (!this.sceneHandled) this.hud.showTitle();
    requestAnimationFrame((ts) => this.loop(ts));
    // Exposed for automated play-testing (driving, lap and state checks).
    window.__game = this;
    window.__track = { pointAtDistance, trackLength };
  }

  // --- Setup ----------------------------------------------------------------
  placeCarsOnGrid() {
    // Player starts at the back of the grid (slot 3) for a proper fight.
    const order = [this.opponents[0].car, this.opponents[1].car, this.opponents[2].car, this.player];
    order.forEach((car, i) => {
      const s = gridSlot(i);
      car.reset(s.x, s.y, s.angle);
      car.distance = 0;
      car.hintIndex = 0;
      // Cumulative race distance: negative while still behind the line.
      car.raceDistance = -(60 + Math.floor(i / 2) * 90);
    });
  }

  newRace() {
    this.player = new Car({ name: 'COMET', colour: this.playerColour, x: 0, y: 0, angle: 0, isPlayer: true });
    this.opponents = makeOpponents();
    this.opponents.forEach((o) => o.spawn(0, 0, 0));
    this.placeCarsOnGrid();
    this.progress = makeRaceProgress();
    this.raceMs = 0;
    this.lapStartMs = 0;
    this.bestLapMs = null;
    this.lapTimes = [];
    this.finishOrder = [];
    this.finishedCars = new Map();
    this.raceResults = null;
    this.countdownStage = null;
    this.renderer.skids = [];
    this.renderer.particles = [];
  }

  // Deterministic screenshot presets. These only run when ?scene= is present.
  // Returns true when a scene preset was applied (caller then skips the title).
  setupScene() {
    this.sceneHandled = false;
    if (!this.scene) {
      this.newRace();
      return false;
    }
    this.newRace();
    if (this.scene === 'grid') {
      this.state = 'countdown';
      this.countdownT = 0.4;
      this.countdownStage = '3';
      this.hud.hideTitle();
      this.hud.showHud();
      this.hud.setCountdown('3');
      this.sceneHandled = true;
      return true;
    }
    if (this.scene === 'race') {
      // Mid-race, lap 2, player P2 chasing the leader through a corner.
      this.state = 'racing';
      this.raceMs = 74250;
      this.lapStartMs = 38000;
      this.progress.lap = 2;
      this.progress.nextGate = 1;
      this.bestLapMs = 36250;
      this.lapTimes = [36250];
      const spots = [0.30, 0.315, 0.275, 0.29]; // player, VEX, JUNO, BRAM
      const cars = [this.player, ...this.opponents.map((o) => o.car)];
      cars.forEach((car, i) => {
        const p = pointAtDistance(spots[i] * trackLength());
        car.x = p.x; car.y = p.y; car.angle = p.angle;
        car.speed = i === 0 ? 470 : 440 + i * 12;
        car.distance = spots[i] * trackLength();
        car.hintIndex = Math.round(spots[i] * 1200);
        car.raceDistance = trackLength() + spots[i] * trackLength();
      });
      this.hud.hideTitle();
      this.hud.showHud();
      this.sceneHandled = true;
      return true;
    }
    if (this.scene === 'finish') {
      this.state = 'finished';
      this.raceMs = 118400;
      this.raceResults = [
        { name: 'COMET', bestLap: 35400, total: 108400 },
        { name: 'VEX', bestLap: 36100, total: 110200 },
        { name: 'JUNO', bestLap: 36900, total: 112800 },
        { name: 'BRAM', bestLap: 37400, total: 115100 },
      ];
      this.hud.hideTitle();
      this.hud.showHud();
      this.hud.showResults(this.raceResults, 'COMET');
      // Final HUD values behind the results overlay.
      this.hud.update({ lap: TOTAL_LAPS, position: 1, totalCars: 4, speedKmh: 0, raceMs: 118400, bestLapMs: 35400 });
      // Park the cars just past the finish line for the backdrop.
      const cars = [this.player, ...this.opponents.map((o) => o.car)];
      cars.forEach((car, i) => {
        const p = pointAtDistance(40 + i * 70);
        car.x = p.x; car.y = p.y; car.angle = p.angle;
        car.speed = 0;
        car.raceDistance = 3 * trackLength() + 40 + i * 70;
      });
      this.hud.drawMinimap(cars);
      this.sceneHandled = true;
      return true;
    }
    if (this.scene === 'drift') {
      // Player sliding through the hairpin (fraction ~0.86 of the lap) with
      // skid marks already laid down on the way in.
      this.state = 'racing';
      this.raceMs = 51200;
      this.lapStartMs = 15000;
      this.progress.lap = 1;
      this.progress.nextGate = 2;
      this.bestLapMs = null;
      const hairpin = pointAtDistance(0.865 * trackLength());
      this.player.x = hairpin.x; this.player.y = hairpin.y;
      this.player.angle = hairpin.angle;
      this.player.speed = 430;
      this.player.lateral = 120;
      this.player.drifting = true;
      this.player.distance = 0.865 * trackLength();
      this.player.hintIndex = Math.round(0.865 * 1200);
      this.player.raceDistance = 0.865 * trackLength();
      for (let i = 0; i < 40; i++) {
        const p = pointAtDistance((0.845 + i * 0.0005) * trackLength());
        this.renderer.addSkid(p.x + (i % 2 ? -14 : 14), p.y, p.angle);
      }
      const cars = this.opponents.map((o) => o.car);
      cars.forEach((car, i) => {
        const p = pointAtDistance((0.85 + i * 0.006) * trackLength());
        car.x = p.x; car.y = p.y; car.angle = p.angle;
        car.speed = 420;
        car.distance = (0.85 + i * 0.006) * trackLength();
        car.raceDistance = (0.85 + i * 0.006) * trackLength();
      });
      this.hud.hideTitle();
      this.hud.showHud();
      this.sceneHandled = true;
      return true;
    }
    // Unknown scene value: fall back to the normal title screen.
    this.state = 'title';
    return false;
  }

  // --- State transitions -----------------------------------------------------
  startRace() {
    this.sound.ensure();
    this.newRace();
    this.state = 'countdown';
    this.countdownT = 0;
    this.countdownStage = '3';
    this.hud.hideTitle();
    this.hud.hideResults();
    this.hud.hidePause();
    this.hud.showHud();
    this.hud.setCountdown('3');
    this.sound.countdownBeep(false);
  }

  resume() {
    this.state = this.prevState;
    this.hud.hidePause();
  }

  toTitle() {
    this.state = 'title';
    this.sound.stopEngine();
    this.newRace();
    this.hud.hidePause();
    this.hud.hideResults();
    this.hud.showTitle();
  }

  handleKey(code) {
    if (code === 'KeyM') {
      this.sound.setMuted(!this.sound.muted);
      this.hud.toast(this.sound.muted ? 'MUTED' : 'SOUND ON');
      return;
    }
    if (code === 'KeyR' && (this.state === 'racing' || this.state === 'finished' || this.state === 'paused')) {
      this.startRace();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (this.state === 'racing' || this.state === 'countdown') {
        this.prevState = this.state;
        this.state = 'paused';
        this.hud.showPause();
        this.sound.stopEngine();
      } else if (this.state === 'paused') {
        this.resume();
      }
      return;
    }
    if (code === 'Enter' && this.state === 'title') this.startRace();
  }

  // --- Race logic ------------------------------------------------------------
  updateCountdown(dt) {
    this.countdownT += dt;
    // Keep the minimap live during the countdown too.
    this.hud.drawMinimap([this.player, ...this.opponents.map((o) => o.car)]);
    const stages = [
      [0, '3', '3'], [1, '2', '2'], [2, '1', '1'], [3, 'go', 'GO!'],
    ];
    for (const [t, stage, label] of stages) {
      if (this.countdownT >= t && this.countdownStage !== stage && this.countdownT < t + dt + 0.001) {
        this.countdownStage = stage;
        this.hud.setCountdown(label);
        this.sound.countdownBeep(stage === 'go');
        if (stage === 'go') {
          this.state = 'racing';
          this.raceMs = 0;
          this.lapStartMs = 0;
          setTimeout(() => this.hud.setCountdown(''), 700);
        }
      }
    }
  }

  positionOf(car) {
    // Rank by cumulative race distance; finished cars first, by finish time.
    const all = [this.player, ...this.opponents.map((o) => o.car)];
    const scored = all.map((c) => ({
      car: c,
      score: c.raceDistance || 0,
      finished: this.finishedCars.has(c.name),
      finishMs: this.finishedCars.get(c.name)?.total ?? Infinity,
    }));
    scored.sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return a.finishMs - b.finishMs;
      return b.score - a.score;
    });
    return scored.findIndex((s) => s.car === car) + 1;
  }

  // Signed forward progress between two wrapped distances along the track.
  static trackDelta(prev, next) {
    const total = trackLength();
    let d = next - prev;
    if (d < -total / 2) d += total;
    if (d > total / 2) d -= total;
    return d;
  }

  updateRacing(dt) {
    this.raceMs += dt * 1000;

    // Player.
    const prevDist = this.player.distance;
    const off = isOffTrack(this.player.x, this.player.y, this.player.hintIndex);
    this.player.update(dt, this.input.driveInput(), off.off);
    const near = nearestOnTrack(this.player.x, this.player.y, this.player.hintIndex);
    this.player.hintIndex = near.index;
    this.player.distance = distanceAlong(near.index);
    this.player.raceDistance += Game.trackDelta(prevDist, this.player.distance);
    if (off.off && Math.abs(this.player.speed) > 150) {
      this.renderer.addDust(this.player.x, this.player.y, 1);
    }

    // Lap / checkpoint logic.
    const event = updateRaceProgress(this.progress, prevDist, this.player.distance);
    if (event === 'gate') {
      this.sound.checkpointChime();
      this.hud.toast('CHECKPOINT');
    } else if (event === 'lap') {
      const lapMs = this.raceMs - this.lapStartMs;
      this.lapTimes.push(lapMs);
      if (this.bestLapMs == null || lapMs < this.bestLapMs) this.bestLapMs = lapMs;
      this.lapStartMs = this.raceMs;
      if (this.progress.lap > TOTAL_LAPS) {
        this.finishRace('COMET');
      } else {
        this.sound.checkpointChime();
        this.hud.toast(`LAP ${Math.min(this.progress.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`);
      }
    }

    // AI opponents.
    for (const opp of this.opponents) {
      const prevOppDist = opp.car.distance;
      opp.update(dt, this.player.raceDistance - opp.car.raceDistance);
      opp.car.raceDistance += Game.trackDelta(prevOppDist, opp.car.distance);
    }
    // AI lap counting: each AI tracks total distance travelled.
    for (const opp of this.opponents) {
      opp.totalTravel = (opp.totalTravel || 0) + Math.abs(opp.car.speed) * dt;
      const lapsDone = Math.floor(opp.totalTravel / trackLength());
      if (lapsDone >= TOTAL_LAPS && !this.finishedCars.has(opp.name)) {
        this.finishRace(opp.name);
      }
    }

    // Car-to-car collisions.
    const all = [this.player, ...this.opponents.map((o) => o.car)];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) all[i].separate(all[j]);
    }

    // Skid marks + dust while drifting.
    if (this.player.skid > 0.25) {
      const rear = 16;
      const bx = this.player.x - Math.cos(this.player.angle) * rear;
      const by = this.player.y - Math.sin(this.player.angle) * rear;
      this.renderer.addSkid(bx, by, this.player.angle);
      if (Math.random() < 0.5) this.renderer.addDust(bx, by, 1, 'rgba(200,200,210,0.4)');
    }

    // Engine + skid audio.
    this.sound.updateEngine(Math.abs(this.player.speed) / MAX_SPEED, this.player.skid > 0.3);

    // Camera follows the player, zooming out with speed.
    const targetZoom = 0.85 - Math.min(0.15, Math.abs(this.player.speed) / MAX_SPEED * 0.15);
    this.camera.zoom += (targetZoom - this.camera.zoom) * Math.min(1, dt * 3);
    const lookX = this.player.x + Math.cos(this.player.angle) * Math.abs(this.player.speed) * 0.25;
    const lookY = this.player.y + Math.sin(this.player.angle) * Math.abs(this.player.speed) * 0.25;
    this.camera.x += (lookX - this.camera.x) * Math.min(1, dt * 5);
    this.camera.y += (lookY - this.camera.y) * Math.min(1, dt * 5);

    // HUD.
    const pos = this.positionOf(this.player);
    this.hud.update({
      lap: this.progress.lap,
      position: pos,
      totalCars: 4,
      speedKmh: this.player.kmh(),
      raceMs: this.raceMs,
      bestLapMs: this.bestLapMs,
    });
    this.hud.drawMinimap(all);
  }

  finishRace(name) {
    const total = Math.round(this.raceMs);
    const best = this.bestLapMs;
    this.finishedCars.set(name, { total, bestLap: best, lap: TOTAL_LAPS });
    if (name === 'COMET') {
      this.sound.finishFanfare();
      this.sound.stopEngine();
      this.state = 'finished';
      // Build final standings: player + AI with plausible totals.
      const rows = [{ name: 'COMET', bestLap: best ?? total, total }];
      for (const opp of this.opponents) {
        const fin = this.finishedCars.get(opp.name);
        if (fin) rows.push({ name: opp.name, bestLap: fin.bestLap ?? 0, total: fin.total });
        else {
          const behind = 1500 + Math.random() * 6000;
          rows.push({ name: opp.name, bestLap: Math.round((best ?? 36000) + 800 + Math.random() * 2000), total: Math.round(total + behind) });
        }
      }
      rows.sort((a, b) => a.total - b.total);
      this.raceResults = rows;
      this.hud.showResults(rows, 'COMET');
      this.hud.setCountdown('');
    } else {
      // An AI finished first; keep racing until the player finishes.
      this.hud.toast(`${name} FINISHES!`);
    }
  }

  // --- Main loop ---------------------------------------------------------------
  loop(ts) {
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000 || 0.016);
    this.lastTs = ts;

    if (this.state === 'countdown') this.updateCountdown(dt);
    else if (this.state === 'racing') this.updateRacing(dt);
    else if (this.state === 'title' || this.state === 'finished') {
      // Idle camera drift on the title screen; parked cars on results.
      if (this.state === 'title') {
        const t = ts / 1000;
        this.camera.x = 1900 + Math.cos(t * 0.05) * 500;
        this.camera.y = 1200 + Math.sin(t * 0.05) * 350;
        this.camera.zoom = 0.42;
      }
      this.renderer.update(dt);
    }
    if (this.state === 'racing' || this.state === 'countdown') this.renderer.update(dt);

    const cars = this.player ? [this.player, ...this.opponents.map((o) => o.car)] : [];
    this.renderer.draw({
      player: this.player || new Car({ name: '', colour: '#fff', x: 0, y: 0, angle: 0 }),
      cars,
      camera: this.camera,
      countdownStage: this.state === 'countdown' ? this.countdownStage : null,
    });

    requestAnimationFrame((t) => this.loop(t));
  }
}

new Game();
