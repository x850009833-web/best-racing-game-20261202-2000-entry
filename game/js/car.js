// car.js — arcade car physics: acceleration, braking, steering, drift,
// off-track slowdown. Speed is stored in world units per second; the HUD
// converts it to km/h.

export const MAX_SPEED = 620;      // world units/s (~230 km/h on the HUD scale)
export const MAX_REVERSE = 180;
const ACCEL = 420;
const BRAKE = 700;
const DRAG = 0.35;                 // natural rolling drag, per second
const OFFTRACK_DRAG = 2.4;         // extra drag on grass / runoff
const STEER_RATE = 2.6;            // radians per second at full lock, low speed
const GRIP = 8.0;                  // how fast lateral velocity is killed (grip)
const DRIFT_GRIP = 2.2;            // grip while the handbrake is held

export class Car {
  constructor({ name, colour, x, y, angle, isPlayer = false }) {
    this.name = name;
    this.colour = colour;
    this.isPlayer = isPlayer;
    this.x = x;
    this.y = y;
    this.angle = angle;            // heading, radians
    this.speed = 0;                // forward speed, world units/s
    this.lateral = 0;              // sideways slip velocity (drift)
    this.steer = 0;                // smoothed steering input -1..1
    this.drifting = false;
    this.offTrack = false;
    this.distance = 0;             // distance along the track (progress)
    this.raceDistance = 0;         // cumulative distance since the race start
    this.hintIndex = 0;            // nearest-sample hint for the next lookup
    this.skid = 0;                 // 0..1 skid intensity, for marks + sound
    this.distanceTravelled = 0;
  }

  reset(x, y, angle) {
    this.x = x; this.y = y; this.angle = angle;
    this.speed = 0; this.lateral = 0; this.steer = 0;
    this.drifting = false; this.offTrack = false; this.skid = 0;
    this.distanceTravelled = 0;
  }

  // input: { throttle: 0..1, brake: 0..1, steer: -1..1, handbrake: bool }
  // offTrack: bool — true when the car is on grass / runoff.
  update(dt, input, offTrack) {
    this.offTrack = offTrack;
    // Steering smooths in, and bites less the faster the car goes.
    const steerTarget = input.steer;
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 10);
    const speedFactor = 1 / (1 + Math.abs(this.speed) / 320);
    const steerAuthority = STEER_RATE * speedFactor * (this.speed >= 0 ? 1 : -1);
    this.drifting = input.handbrake && Math.abs(this.speed) > 120;

    // Longitudinal forces.
    if (input.throttle > 0) this.speed += ACCEL * input.throttle * dt;
    if (input.brake > 0) {
      if (this.speed > 20) this.speed -= BRAKE * input.brake * dt;
      else this.speed -= ACCEL * 0.55 * input.brake * dt; // reverse
    }
    // Drag.
    const drag = DRAG + (offTrack ? OFFTRACK_DRAG : 0) + (this.drifting ? 0.5 : 0);
    this.speed -= this.speed * drag * dt;
    if (this.speed > MAX_SPEED) this.speed = MAX_SPEED;
    if (this.speed < -MAX_REVERSE) this.speed = -MAX_REVERSE;
    if (Math.abs(this.speed) < 4 && input.throttle === 0 && input.brake === 0) this.speed = 0;

    // Yaw: sharper when drifting.
    const yawRate = steerAuthority * this.steer * (this.drifting ? 1.55 : 1);
    this.angle += yawRate * dt * Math.min(1, Math.abs(this.speed) / 60 + 0.15);

    // Lateral slip: handbrake throws the tail out, grip pulls it back.
    const grip = this.drifting ? DRIFT_GRIP : GRIP;
    const targetLateral = this.drifting ? this.steer * 150 : 0;
    this.lateral += (targetLateral - this.lateral) * Math.min(1, grip * dt * 0.4);
    if (!this.drifting) this.lateral *= Math.max(0, 1 - grip * dt);

    // Integrate.
    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const nx = -fy;
    const ny = fx;
    const vx = fx * this.speed + nx * this.lateral;
    const vy = fy * this.speed + ny * this.lateral;
    this.x += vx * dt;
    this.y += vy * dt;
    this.distanceTravelled += Math.abs(this.speed) * dt;

    // Skid intensity for marks, particles and sound.
    const slip = Math.abs(this.lateral) + (this.drifting ? 120 : 0);
    this.skid = Math.min(1, Math.max(0, (slip - 60) / 160));
  }

  // Push this car away from another car after a collision.
  separate(other) {
    const dx = this.x - other.x;
    const dy = this.y - other.y;
    const d = Math.hypot(dx, dy);
    const min = 44;
    if (d > 0.01 && d < min) {
      const push = (min - d) / 2;
      const ux = dx / d;
      const uy = dy / d;
      this.x += ux * push;
      this.y += uy * push;
      other.x -= ux * push;
      other.y -= uy * push;
      const exchange = this.speed * 0.08;
      this.speed -= exchange;
      other.speed += exchange * 0.6;
    }
  }

  // HUD speed in km/h (tuned so top speed reads ~230 km/h).
  kmh() { return Math.round(Math.abs(this.speed) * 0.372); }
}
