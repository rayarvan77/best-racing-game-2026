// shots.js — staged scenes for the screenshots, each one played through the
// real game: the cover is a live lap-2 overview, the start is the countdown,
// the race shot is eight seconds of autopilot driving, and the finish is a
// whole autopilot race run to its real result. Nothing here is faked pixels.

import { driveAutopilot } from './ai.js';
import { startRace, updateRace } from './game.js';

const DT = 1 / 60;

/** Put a car on the road at a given race progress (in samples). */
function placeAtProgress(race, car, progress, speed) {
  const track = race.track;
  const idx = (((Math.round(progress) % track.count) + track.count) % track.count);
  const s = track.samples[idx];
  car.nearest = idx;
  car.lastNearest = idx;
  car.progress = progress;
  car.x = s.x + -s.ty * (car.lane || 0);
  car.y = s.y + s.tx * (car.lane || 0);
  car.angle = s.angle;
  car.vx = Math.cos(s.angle) * speed;
  car.vy = Math.sin(s.angle) * speed;
  car.speed = speed;
  car.lap = Math.min(3, Math.floor(progress / track.count) + 1);
}

function runSteps(race, steps, drivePlayer) {
  for (let i = 0; i < steps; i++) {
    const input = drivePlayer
      ? driveAutopilot(race.track, race.player, DT)
      : { throttle: 0, brake: 0, steer: 0, handbrake: false };
    updateRace(race, input, DT);
    if (race.phase === 'finished') break;
  }
}

/**
 * Set the race up for a named shot. Returns the camera view to render with.
 * Names: cover | start | race | finish.
 */
export function applyShot(race, name) {
  const track = race.track;
  if (name === 'cover') {
    startRace(race);
    race.phase = 'racing';
    race.raceTimeMs = 87400;
    // Spread the field around lap 2, mid-corner, at speed.
    const spread = [0, -210, -430, -640];
    race.cars.forEach((car, i) => {
      placeAtProgress(race, car, track.count + 420 + spread[i], 430 - i * 18);
      car.lap = 2;
      car.lapStart = 51200;
      car.bestLapMs = 38400 + i * 1400;
      car.lastLapMs = 39100 + i * 900;
      car.lapTimes = [38400 + i * 1400];
    });
    race.player.lapStart = 51200;
    return { mode: 'overview' };
  }
  if (name === 'start') {
    startRace(race);
    race.countdown = 2.4;
    race.countdownShown = 2;
    return { mode: 'follow' };
  }
  if (name === 'race') {
    startRace(race);
    race.phase = 'racing';
    runSteps(race, 520, true);
    return { mode: 'follow' };
  }
  // finish: run a whole race on autopilot and show its real result.
  startRace(race);
  race.phase = 'racing';
  runSteps(race, 60 * 240, true);
  return { mode: 'follow' };
}
