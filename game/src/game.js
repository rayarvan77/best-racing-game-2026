// game.js — the race itself: phases, laps, timing and positions. The
// physics moves the cars; this file decides what the race means.

import { createCar, stepCar } from './physics.js';
import { driveAI, RIVALS } from './ai.js';

export const TOTAL_LAPS = 3;
export const COUNTDOWN_SECONDS = 3;

/** Grid order: the player starts last, so there is always someone to chase. */
const GRID = [
  { name: 'You', color: '#e03131', accent: '#7f1d1d', isPlayer: true, pace: 1, lane: 0 },
  ...RIVALS.map((r) => ({ ...r, isPlayer: false, pace: r.pace, lane: r.lane })),
];

export function createRace(track) {
  const cars = [];
  // Stagger the grid behind the start line: two rows, two cars a row.
  // The player starts last (row 3), so there is always someone to chase.
  // Each car points where the road is going (40 samples ahead), not where
  // it is: the approach to the line curves, and a car pointed at the wall
  // would beach itself before the driver can react.
  for (let i = 0; i < GRID.length; i++) {
    const g = GRID[i];
    const row = GRID.length - 1 - i;
    const startIndex = (track.count - 14 - row * 14 + track.count) % track.count;
    const car = createCar(track, {
      name: g.name,
      color: g.color,
      accent: g.accent,
      isPlayer: g.isPlayer,
      startIndex,
      lateral: i % 2 === 0 ? -34 : 34,
      startProgress: -14 - row * 14,
    });
    car.angle = track.samples[(startIndex + 40) % track.count].angle;
    car.pace = g.pace;
    car.lane = g.lane;
    car.gridRow = row;
    cars.push(car);
  }
  return {
    track,
    cars,
    player: cars[0],
    phase: 'title', // title | countdown | racing | finished
    countdown: COUNTDOWN_SECONDS,
    countdownShown: 3,
    raceTimeMs: 0,
    results: null,
    message: '',
    messageUntil: 0,
    sparks: [],
  };
}

/** Format milliseconds as M:SS.mmm. */
export function formatTime(ms) {
  if (ms == null || !Number.isFinite(ms)) return '--:--.---';
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const rest = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(rest).padStart(3, '0')}`;
}

/** Position of a car in the field, 1-based, from lap progress. */
export function positions(race) {
  const order = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.progress - a.progress;
  });
  const pos = new Map();
  order.forEach((car, i) => pos.set(car, i + 1));
  return pos;
}

function lapOf(car, track) {
  return Math.floor(car.progress / track.count) + 1;
}

function checkLap(car, race) {
  const lap = lapOf(car, race.track);
  if (lap > car.lap) {
    const now = race.raceTimeMs;
    const lapMs = now - car.lapStart;
    car.lapTimes.push(lapMs);
    car.lastLapMs = lapMs;
    if (car.bestLapMs == null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.lap = Math.min(lap, TOTAL_LAPS);
    car.lapStart = now;
    if (car.isPlayer && lap <= TOTAL_LAPS) {
      race.message = `LAP ${lap}/${TOTAL_LAPS}`;
      race.messageUntil = now + 1800;
    }
    if (lap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = now;
      if (car.isPlayer) {
        race.message = 'FINISH!';
        race.messageUntil = now + 2500;
      }
    }
  }
}

function finishRace(race) {
  const pos = positions(race);
  race.results = [...race.cars]
    .sort((a, b) => pos.get(a) - pos.get(b))
    .map((car) => ({
      name: car.name,
      color: car.color,
      position: pos.get(car),
      totalMs: car.finished ? car.finishTime : null,
      bestLapMs: car.bestLapMs,
      lapTimes: car.lapTimes,
    }));
  race.phase = 'finished';
}

/** Put a car back on the centreline just behind where it went off. */
export function resetCarToTrack(race, car) {
  const s = race.track.samples[car.nearest];
  car.x = s.x;
  car.y = s.y;
  car.angle = s.angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
}

export function startRace(race) {
  for (const car of race.cars) {
    car.progress = car.startProgress;
    car.lastNearest = car.startIndex;
    car.nearest = car.startIndex;
    car.lap = 1;
    car.lapTimes = [];
    car.bestLapMs = null;
    car.lastLapMs = null;
    car.finished = false;
    car.finishTime = null;
    car.lapStart = 0;
    car.vx = 0;
    car.vy = 0;
    car.speed = 0;
    car.skid = [];
    const s = race.track.samples[car.startIndex];
    const side = car.gridRow % 2 === 0 ? -34 : 34;
    car.x = s.x + -s.ty * side;
    car.y = s.y + s.tx * side;
    car.angle = race.track.samples[(car.startIndex + 40) % race.track.count].angle;
  }
  race.raceTimeMs = 0;
  race.results = null;
  race.phase = 'countdown';
  race.countdown = COUNTDOWN_SECONDS;
  race.countdownShown = 3;
  race.message = '';
}

/**
 * Advance the race by dt seconds. `playerInput` is the live keyboard/mouse
 * input; during the countdown and after the finish the cars hold still.
 */
export function updateRace(race, playerInput, dt) {
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const shown = Math.ceil(race.countdown);
    if (shown !== race.countdownShown) race.countdownShown = shown;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.message = 'GO!';
      race.messageUntil = 800;
    }
    return;
  }
  if (race.phase !== 'racing') return;

  race.raceTimeMs += dt * 1000;
  const player = race.player;

  for (const car of race.cars) {
    if (car.finished) continue;
    let input;
    if (car.isPlayer) {
      input = playerInput;
    } else {
      // Rubber band: a rival 600+ samples behind gets +6% pace, a leader
      // 600+ ahead loses 5%. The field stays close for a whole race.
      const gap = player.progress - car.progress;
      const band = gap > 600 ? 1.06 : gap < -600 ? 0.95 : 1;
      input = driveAI(race.track, car, dt, car.pace, band);
    }
    stepCar(car, input, dt, race.track);
    checkLap(car, race);
    if (car.scraping && Math.random() < 0.6) {
      race.sparks.push({ x: car.x, y: car.y, vx: (Math.random() - 0.5) * 160, vy: (Math.random() - 0.5) * 160, t: 0 });
    }
  }
  for (const s of race.sparks) {
    s.t += dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }
  race.sparks = race.sparks.filter((s) => s.t < 0.5);

  const allFinished = race.cars.every((c) => c.finished);
  const playerDone = player.finished;
  const graceOver =
    playerDone && race.raceTimeMs - player.finishTime > 12000;
  if (allFinished || graceOver) finishRace(race);
}
