// physics.js — one car, its velocity and the road's edge. A car is a point
// with a heading and a 2D velocity; grip pulls the velocity toward the
// heading, the handbrake lets it slide, and the track edge pushes back.

import { nearestSample } from './track.js';

export const CAR_HALF_LENGTH = 17;
export const CAR_HALF_WIDTH = 9;
export const TOP_SPEED = 620; // px/s on tarmac (~ 223 km/h on the HUD scale)
export const ENGINE_ACCEL = 460;
export const BRAKE_ACCEL = 720;
export const OFFTRACK_ACCEL = 200;
export const OFFTRACK_DRAG = 1.15;
export const ONTRACK_DRAG = 0.22;

/**
 * A car. `progress` is the distance raced along the centreline in samples
 * (float, keeps growing past the start line); `lap` is derived from it.
 */
export function createCar(track, opts) {
  const s = track.samples[opts.startIndex % track.count];
  const angle = s.angle + (opts.angleOffset || 0);
  return {
    name: opts.name,
    color: opts.color,
    accent: opts.accent,
    isPlayer: !!opts.isPlayer,
    x: s.x + -s.ty * (opts.lateral || 0),
    y: s.y + s.tx * (opts.lateral || 0),
    angle,
    vx: 0,
    vy: 0,
    steer: 0,
    speed: 0,
    offTrack: false,
    scraping: false,
    drifting: false,
    nearest: 0,
    startIndex: opts.startIndex % track.count,
    startProgress: opts.startProgress || 0,
    progress: opts.startProgress || 0,
    lap: 1,
    finished: false,
    finishTime: null,
    lapTimes: [],
    lapStart: 0,
    lastLapMs: null,
    bestLapMs: null,
    skid: [], // recent {x, y, angle} marks, drawn faded
  };
}

function wrapDelta(a, b, count) {
  let d = a - b;
  while (d > count / 2) d -= count;
  while (d < -count / 2) d += count;
  return d;
}

/**
 * Advance one car by dt seconds. `input` is {throttle 0..1, brake 0..1,
 * steer -1..1, handbrake bool}. Returns nothing; mutates the car in place.
 */
export function stepCar(car, input, dt, track) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const px = -fy;
  const py = fx;
  let vF = car.vx * fx + car.vy * fy; // forward speed
  let vL = car.vx * px + car.vy * py; // lateral speed

  // Where is the car relative to the road?
  const near = nearestSample(track, car.x, car.y, car.nearest);
  car.nearest = near.index;
  car.offTrack = near.dist > track.halfWidth;
  const onRoad = !car.offTrack;

  // Engine and brakes work along the heading.
  const accel = onRoad ? ENGINE_ACCEL : OFFTRACK_ACCEL;
  if (input.throttle > 0) vF += accel * input.throttle * dt;
  if (input.brake > 0) {
    if (vF > 5) vF -= BRAKE_ACCEL * input.brake * dt;
    else vF -= 160 * input.brake * dt; // reverse, slowly
  }
  if (vF > TOP_SPEED) vF = TOP_SPEED;
  if (vF < -120) vF = -120;

  // Drag: gentle on tarmac, heavy in the grass.
  const drag = onRoad ? ONTRACK_DRAG : OFFTRACK_DRAG;
  const dragKeep = Math.max(0, 1 - drag * dt * 0.35);
  vF *= dragKeep;
  vL *= dragKeep;

  // Write the updated split back into the velocity vector.
  car.vx = fx * vF + px * vL;
  car.vy = fy * vF + py * vL;

  // Steering: the wheel turns the car faster as it gathers speed, then less
  // again at very high speed (a 200 km/h car carves an arc, it does not
  // spin), and a car with its foot down can always steer away from a wall
  // even from a standstill. Reversing flips the wheel.
  const fwdSpeed = Math.abs(vF);
  const gripTurn = Math.min(1, fwdSpeed / 220);
  const highSpeedCap = Math.min(1, 320 / Math.max(320, fwdSpeed));
  const creep = input.throttle > 0 && fwdSpeed < 40 ? 0.45 : 0;
  const steerRate = 2.7 * Math.max(gripTurn * highSpeedCap, creep) * (vF >= -5 ? 1 : -1);
  car.steer += (input.steer - car.steer) * Math.min(1, dt * 10);
  car.angle += car.steer * steerRate * dt;

  // Grip: after the heading changes, the velocity is re-split along the new
  // heading and the lateral part is scrubbed off. With the handbrake down
  // the lateral slide survives, which is what a drift is.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const npx = -nfy;
  const npy = nfx;
  const vF2 = car.vx * nfx + car.vy * nfy;
  const vL2 = car.vx * npx + car.vy * npy;
  const grip = input.handbrake ? 2.2 : 9.0;
  const keptLateral = vL2 * Math.max(0, 1 - grip * dt);
  car.vx = nfx * vF2 + npx * keptLateral;
  car.vy = nfy * vF2 + npy * keptLateral;

  car.drifting = Math.abs(keptLateral) > 90 && Math.abs(vF) > 220;
  if (car.drifting) {
    car.skid.push({ x: car.x, y: car.y, angle: car.angle, t: 0 });
    if (car.skid.length > 90) car.skid.shift();
  }
  for (const mark of car.skid) mark.t += dt;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // The wall: the road edge is a soft clamp. Push the car back inside,
  // scrub the outward velocity, spark and slow down. While scraping, the
  // wall also deflects the car toward the road's direction, so a car that
  // spins into it nose-first slides along it and rejoins instead of
  // pinning itself there.
  const near2 = nearestSample(track, car.x, car.y, car.nearest);
  car.nearest = near2.index;
  car.scraping = false;
  const limit = track.halfWidth - CAR_HALF_WIDTH - 2;
  if (near2.dist > limit) {
    const s = near2.sample;
    const over = near2.dist - limit;
    const nx = (car.x - s.x) / (near2.dist || 1);
    const ny = (car.y - s.y) / (near2.dist || 1);
    car.x -= nx * over;
    car.y -= ny * over;
    const outward = car.vx * nx + car.vy * ny;
    if (outward > 0) {
      car.vx -= nx * outward;
      car.vy -= ny * outward;
      car.scraping = true;
      car.speed = Math.hypot(car.vx, car.vy);
      let diff = s.angle - car.angle;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      car.angle += diff * Math.min(1, dt * 1.5);
    }
  }

  // Race progress only counts while on the road: cutting across the grass
  // buys nothing. Progress is measured in centreline samples.
  const dIndex = wrapDelta(car.nearest, car.lastNearest ?? car.nearest, track.count);
  car.lastNearest = car.nearest;
  if (!car.offTrack && Math.abs(dIndex) < 40) car.progress += dIndex;
  car.speed = Math.hypot(car.vx, car.vy);
}
