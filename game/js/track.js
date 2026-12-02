// track.js — Sunset Ridge circuit: centerline spline, kerbs, checkpoints, lap logic.
// The circuit is a closed loop: long main straight, fast right sweeper,
// S-curves across the top, and a tight hairpin on the left.

export const TRACK_WIDTH = 170;          // asphalt half-width is TRACK_WIDTH / 2
export const TOTAL_LAPS = 3;

// Control points of the centerline (world units). The start/finish straight
// runs along the bottom, from control point 0 towards point 1.
const CONTROL_POINTS = [
  [700, 1950],
  [1600, 1950],
  [2500, 1900],
  [3100, 1650],
  [3300, 1200],
  [3200, 750],
  [2750, 500],
  [2200, 480],
  [1850, 650],
  [1500, 480],
  [1050, 550],
  [750, 850],
  [550, 1250],
  [700, 1600],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Dense samples of the closed loop, evenly spaced in arc length.
function buildSamples() {
  const raw = [];
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < 24; s++) raw.push(catmullRom(p0, p1, p2, p3, s / 24));
  }
  // Resample to even arc-length spacing for stable progress measurement.
  const cumulative = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    cumulative.push(cumulative[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cumulative[cumulative.length - 1];
  const count = 1200;
  const pts = [];
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const d = (i / count) * total;
    while (seg < cumulative.length - 2 && cumulative[seg + 1] < d) seg++;
    const a = raw[seg % raw.length];
    const b = raw[(seg + 1) % raw.length];
    const span = cumulative[seg + 1] - cumulative[seg] || 1;
    const t = (d - cumulative[seg]) / span;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return { points: pts, length: total };
}

const { points: SAMPLES, length: TRACK_LENGTH } = buildSamples();

// Curvature at each sample: used for kerb placement and AI braking.
function buildCurvature() {
  const curv = new Array(SAMPLES.length).fill(0);
  for (let i = 0; i < SAMPLES.length; i++) {
    const a = SAMPLES[(i - 6 + SAMPLES.length) % SAMPLES.length];
    const b = SAMPLES[i];
    const c = SAMPLES[(i + 6) % SAMPLES.length];
    const v1 = [b[0] - a[0], b[1] - a[1]];
    const v2 = [c[0] - b[0], c[1] - b[1]];
    const a1 = Math.atan2(v1[1], v1[0]);
    const a2 = Math.atan2(v2[1], v2[0]);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    curv[i] = d;
  }
  return curv;
}
const CURVATURE = buildCurvature();

export function trackLength() { return TRACK_LENGTH; }
export function sampleCount() { return SAMPLES.length; }
export function sampleAt(i) {
  const idx = ((Math.round(i) % SAMPLES.length) + SAMPLES.length) % SAMPLES.length;
  return SAMPLES[idx];
}
export function curvatureAt(i) {
  const idx = ((Math.round(i) % SAMPLES.length) + SAMPLES.length) % SAMPLES.length;
  return CURVATURE[idx];
}

// Point + heading at a given distance along the loop.
export function pointAtDistance(d) {
  const wrapped = ((d % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  const idx = (wrapped / TRACK_LENGTH) * SAMPLES.length;
  const i0 = Math.floor(idx) % SAMPLES.length;
  const i1 = (i0 + 1) % SAMPLES.length;
  const t = idx - Math.floor(idx);
  const p = [SAMPLES[i0][0] + (SAMPLES[i1][0] - SAMPLES[i0][0]) * t,
             SAMPLES[i0][1] + (SAMPLES[i1][1] - SAMPLES[i0][1]) * t];
  const angle = Math.atan2(SAMPLES[i1][1] - SAMPLES[i0][1], SAMPLES[i1][0] - SAMPLES[i0][0]);
  return { x: p[0], y: p[1], angle, index: idx };
}

// Nearest sample to (x, y). Coarse scan then local refine — fast enough per frame.
export function nearestOnTrack(x, y, hintIndex = 0) {
  let best = hintIndex;
  let bestD = Infinity;
  // Coarse scan every 8th sample, then refine around the winner.
  for (let i = 0; i < SAMPLES.length; i += 8) {
    const dx = SAMPLES[i][0] - x;
    const dy = SAMPLES[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  for (let k = -10; k <= 10; k++) {
    const i = (best + k + SAMPLES.length) % SAMPLES.length;
    const dx = SAMPLES[i][0] - x;
    const dy = SAMPLES[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, distance: Math.sqrt(bestD) };
}

export function distanceAlong(index) {
  return (index / SAMPLES.length) * TRACK_LENGTH;
}

// Signed lateral offset from the centerline at a sample index.
export function lateralOffset(x, y, index) {
  const p = SAMPLES[index];
  const q = SAMPLES[(index + 1) % SAMPLES.length];
  const tx = q[0] - p[0];
  const ty = q[1] - p[1];
  const len = Math.hypot(tx, ty) || 1;
  // Normal pointing left of travel direction.
  const nx = -ty / len;
  const ny = tx / len;
  return (x - p[0]) * nx + (y - p[1]) * ny;
}

export function isOffTrack(x, y, hintIndex = 0) {
  const near = nearestOnTrack(x, y, hintIndex);
  return { off: near.distance > TRACK_WIDTH / 2 + 6, near };
}

// --- Checkpoints & lap logic -------------------------------------------------
// Four sector gates (at 25/50/75% of the lap) plus the start/finish line.
// A lap only counts when every gate was passed in order — no corner cutting.
export const GATE_FRACTIONS = [0.25, 0.5, 0.75];
export const GATE_TOLERANCE = 140; // world units either side of a gate

export function makeRaceProgress() {
  return { nextGate: 0, lap: 1, lapStartDistance: 0, crossedLine: false };
}

// Returns 'gate' when a sector gate is passed, 'lap' when a valid lap is
// completed, or null. progress is mutated.
export function updateRaceProgress(progress, prevDist, newDist) {
  const total = TRACK_LENGTH;
  const wrap = (d) => ((d % total) + total) % total;
  const pd = wrap(prevDist);
  const nd = wrap(newDist);
  // Forward progress within this lap (handles the wrap at the line).
  let delta = nd - pd;
  if (delta < -total / 2) delta += total;
  if (delta > total / 2) delta -= total;
  if (delta <= 0) return null;

  const gateDist = (f) => f * total;
  // Check gates in order.
  if (progress.nextGate < GATE_FRACTIONS.length) {
    const gd = gateDist(GATE_FRACTIONS[progress.nextGate]);
    if (pd < gd && nd >= gd) {
      progress.nextGate++;
      return 'gate';
    }
  }
  // Start/finish line: only counts if all gates were passed.
  if (progress.nextGate >= GATE_FRACTIONS.length) {
    const crossed = pd > total - GATE_TOLERANCE && nd < GATE_TOLERANCE;
    const wrappedPast = pd > nd && pd > total - GATE_TOLERANCE && nd < GATE_TOLERANCE;
    if (crossed || wrappedPast) {
      progress.nextGate = 0;
      progress.lap++;
      progress.crossedLine = true;
      return 'lap';
    }
  }
  return null;
}

// Start/finish line position for the renderer (sample 0 sits on the line).
export function startLine() {
  const p = pointAtDistance(0);
  return { x: p.x, y: p.y, angle: p.angle };
}

// Grid slots: two rows of two, just behind the line.
export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const behind = 60 + row * 90;
  const side = col === 0 ? -42 : 42;
  const p = pointAtDistance(-behind);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * side, y: p.y + ny * side, angle: p.angle };
}

// Track bounds for the minimap and camera clamping.
export function trackBounds() {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of SAMPLES) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}
