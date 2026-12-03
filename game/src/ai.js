// ai.js — the rival drivers. Each one chases a point a little way ahead of
// it on the centreline, at its own lane offset and pace, and brakes for
// corners before it reaches them. A slow rubber band keeps the field close:
// a car far behind gets a little more pace, a runaway leader a little less.

import { maxCurvatureAhead, sampleAhead } from './track.js';
import { TOP_SPEED } from './physics.js';

/** Skill table: how fast each rival is, and which lane it prefers. */
export const RIVALS = [
  { name: 'Mira', color: '#f5b301', accent: '#7a5b00', pace: 0.97, lane: -34 },
  { name: 'Dario', color: '#2f9e44', accent: '#14532d', pace: 0.93, lane: 30 },
  { name: 'Suki', color: '#7048e8', accent: '#3b1d8f', pace: 0.89, lane: -8 },
];

/** How far ahead (in samples) a driver aims, scaled by its speed. */
function lookAhead(car) {
  return Math.round(26 + car.speed * 0.055);
}

/** Target speed from the sharpest bend coming up: brake early, not late. */
function targetSpeed(track, car, pace) {
  const sharp = maxCurvatureAhead(track, car.nearest, 150);
  // Curvature ~0.004 on a straight, ~0.05 in the hairpin.
  const cornerSpeed = 620 - Math.min(430, sharp * 9000);
  return Math.max(150, Math.min(TOP_SPEED, cornerSpeed)) * pace;
}

/**
 * Drive `car` for one step. Returns the input {throttle, brake, steer,
 * handbrake} the physics step consumes. `pace` scales the target speed;
 * `rubberBand` is a small multiplier (1 = neutral).
 */
export function driveAI(track, car, dt, pace, rubberBand) {
  const ahead = lookAhead(car);
  const target = sampleAhead(track, car.nearest, ahead);
  const tx = target.x + -target.ty * (car.lane || 0);
  const ty = target.y + target.tx * (car.lane || 0);
  const dx = tx - car.x;
  const dy = ty - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  const want = targetSpeed(track, car, pace) * (rubberBand || 1);
  const fwd = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
  const throttle = fwd < want ? 1 : 0;
  const brake = fwd > want + 45 ? 0.9 : 0;
  return { throttle, brake, steer, handbrake: false };
}

/** The autopilot: a steady driver used for staged screenshots. */
export function driveAutopilot(track, car, dt) {
  return driveAI(track, car, dt, 0.94, 1);
}
