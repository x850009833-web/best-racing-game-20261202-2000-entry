// opponents.js — AI drivers: follow the racing line, brake for corners,
// run different skill levels, and rubber-band gently so the field stays close.

import { Car, MAX_SPEED } from './car.js';
import {
  pointAtDistance, nearestOnTrack, distanceAlong, lateralOffset, trackLength,
} from './track.js';

const LOOKAHEAD = 260;

export class AiDriver {
  constructor({ name, colour, skill, aggression, lineOffset }) {
    this.name = name;
    this.colour = colour;
    this.skill = skill;           // 0..1 — top speed and cornering confidence
    this.aggression = aggression; // 0..1 — how hard it fights for the line
    this.lineOffset = lineOffset; // preferred lateral offset from the racing line
    this.car = null;
    this.targetSpeed = 0;
  }

  spawn(x, y, angle) {
    this.car = new Car({ name: this.name, colour: this.colour, x, y, angle });
    this.car.distance = 0;
  }

  // Decide throttle / brake / steering for this frame. distanceToPlayer is
  // signed: positive when the AI is ahead of the player.
  decide(dt, distanceToPlayer) {
    const car = this.car;
    const near = nearestOnTrack(car.x, car.y, car.hintIndex);
    car.hintIndex = near.index;
    car.distance = distanceAlong(near.index);

    // Rubber-banding: a little faster when behind, a little slower when ahead.
    // distanceToPlayer is positive when the player is ahead of this AI.
    const band = Math.max(-1, Math.min(1, distanceToPlayer / 900)) * 0.09;

    // Look ahead on the racing line and slow for the corner after it.
    const ahead = pointAtDistance(car.distance + LOOKAHEAD);
    const far = pointAtDistance(car.distance + LOOKAHEAD * 2.2);
    const cornerSharpness = Math.abs(far.angle - ahead.angle);
    let target = MAX_SPEED * (0.78 + 0.20 * this.skill) * (1 + band);
    if (cornerSharpness > 0.35) target *= 0.62;
    else if (cornerSharpness > 0.18) target *= 0.8;
    this.targetSpeed = target;

    // Steering: aim at a point ahead on the line, with this driver's offset.
    const tx = ahead.x + -Math.sin(ahead.angle) * this.lineOffset;
    const ty = ahead.y + Math.cos(ahead.angle) * this.lineOffset;
    const desired = Math.atan2(ty - car.y, tx - car.x);
    let steerErr = desired - car.angle;
    while (steerErr > Math.PI) steerErr -= 2 * Math.PI;
    while (steerErr < -Math.PI) steerErr += 2 * Math.PI;
    const steer = Math.max(-1, Math.min(1, steerErr * 2.4));

    // Keep off the grass: steer back towards the line when running wide.
    const lat = lateralOffset(car.x, car.y, near.index);
    const wide = Math.abs(lat) > 62 ? -Math.sign(lat) * 0.6 : 0;

    const throttle = car.speed < target ? 1 : 0;
    const brake = car.speed > target + 30 ? 1 : 0;
    return {
      throttle,
      brake,
      steer: Math.max(-1, Math.min(1, steer + wide)),
      handbrake: false,
    };
  }

  update(dt, distanceToPlayer) {
    const input = this.decide(dt, distanceToPlayer);
    this.car.update(dt, input, false);
    return input;
  }
}

export function makeOpponents() {
  return [
    new AiDriver({ name: 'VEX', colour: '#f59e0b', skill: 0.92, aggression: 0.85, lineOffset: -18 }),
    new AiDriver({ name: 'JUNO', colour: '#d946ef', skill: 0.84, aggression: 0.6, lineOffset: 22 }),
    new AiDriver({ name: 'BRAM', colour: '#84cc16', skill: 0.76, aggression: 0.5, lineOffset: -30 }),
  ];
}

export { trackLength };
