// main.js — bootstrap and the game loop. Serves three modes: the title
// screen a player starts from, the race itself, and the staged screenshot
// scenes (?shot=cover|start|race|finish) that render one frame and stop.

import { buildTrack } from './track.js';
import { createRace, formatTime, positions, startRace, updateRace, resetCarToTrack, TOTAL_LAPS } from './game.js';
import { createInput, readInput } from './input.js';
import { drawScene, drawMinimap, updateHUD } from './render.js';
import { createSound } from './sound.js';
import { applyShot } from './shots.js';

const track = buildTrack();
const race = createRace(track);
const input = createInput();
const sound = createSound();

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const minimap = document.getElementById('minimap');
const titleScreen = document.getElementById('title-screen');
const finishScreen = document.getElementById('finish-screen');
const finishTable = document.getElementById('finish-table');
const finishTitle = document.getElementById('finish-title');
const pauseScreen = document.getElementById('pause-screen');
const hud = document.getElementById('hud');

let paused = false;
let lastTimestamp = 0;
let lastCountBeep = -1;
let lastLapCount = 1;
let view = { mode: 'follow', w: 1280, h: 800 };

function show(el, on) {
  if (el) el.style.display = on ? 'flex' : 'none';
}

function showTitle() {
  race.phase = 'title';
  show(titleScreen, true);
  show(finishScreen, false);
  show(hud, false);
  drawScene(ctx, race, { mode: 'overview', w: 1280, h: 800 });
}

function beginRace() {
  sound.unlock();
  startRace(race);
  lastCountBeep = -1;
  lastLapCount = 1;
  show(titleScreen, false);
  show(finishScreen, false);
  show(hud, true);
}

function showFinish() {
  const playerPos = positions(race).get(race.player);
  finishTitle.textContent =
    playerPos === 1 ? 'YOU WIN!' : `P${playerPos} — RACE OVER`;
  finishTable.innerHTML = race.results
    .map(
      (r) =>
        `<tr class="${r.name === 'You' ? 'you' : ''}"><td>${r.position}</td>` +
        `<td><span class="dot" style="background:${r.color}"></span>${r.name}</td>` +
        `<td>${r.totalMs != null ? formatTime(r.totalMs) : 'DNF'}</td>` +
        `<td>${r.bestLapMs ? formatTime(r.bestLapMs) : '--:--.---'}</td></tr>`,
    )
    .join('');
  show(finishScreen, true);
}

function frame(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000 || 0.016);
  lastTimestamp = timestamp;

  if (!paused && race.phase !== 'title') {
    const playerInput = readInput(input);
    updateRace(race, playerInput, dt);

    // Countdown beeps and lap chimes, keyed off the race state.
    if (race.phase === 'countdown' && race.countdownShown !== lastCountBeep) {
      lastCountBeep = race.countdownShown;
      sound.count(race.countdownShown <= 0);
    }
    if (race.player.lap !== lastLapCount) {
      lastLapCount = race.player.lap;
      if (race.phase === 'racing') sound.lap();
    }
    if (race.phase === 'finished' && !frame.finishedPlayed) {
      frame.finishedPlayed = true;
      sound.finish();
      showFinish();
    }
    if (race.phase === 'racing') {
      sound.engine(race.player.speed, true);
      if (race.player.scraping) sound.scrape();
    } else {
      sound.engine(0, false);
    }
  }

  if (race.phase !== 'title') {
    drawScene(ctx, race, view);
    updateHUD(race);
    if (minimap) drawMinimap(minimap, race);
  }
  requestAnimationFrame(frame);
}

function bindButtons() {
  const startBtn = document.getElementById('btn-start');
  if (startBtn) startBtn.addEventListener('click', () => {
    frame.finishedPlayed = false;
    beginRace();
  });
  const againBtn = document.getElementById('btn-again');
  if (againBtn) againBtn.addEventListener('click', () => {
    frame.finishedPlayed = false;
    beginRace();
  });
  const titleBtn = document.getElementById('btn-title');
  if (titleBtn) titleBtn.addEventListener('click', showTitle);
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) muteBtn.addEventListener('click', () => {
    sound.setMuted(!sound.isMuted());
    muteBtn.textContent = sound.isMuted() ? 'SOUND OFF' : 'SOUND ON';
  });
  const pauseBtn = document.getElementById('btn-pause');
  if (pauseBtn) pauseBtn.addEventListener('click', togglePause);
}

function togglePause() {
  if (race.phase !== 'racing' && race.phase !== 'countdown') return;
  paused = !paused;
  show(pauseScreen, paused);
}

input.onKey = (code) => {
  if (code === 'KeyM') {
    sound.setMuted(!sound.isMuted());
    const muteBtn = document.getElementById('btn-mute');
    if (muteBtn) muteBtn.textContent = sound.isMuted() ? 'SOUND OFF' : 'SOUND ON';
  }
  if (code === 'KeyP') togglePause();
  if (code === 'KeyR' && race.phase === 'racing') resetCarToTrack(race, race.player);
  if (code === 'Enter' && race.phase === 'title') {
    frame.finishedPlayed = false;
    beginRace();
  }
  if (code === 'Enter' && race.phase === 'finished') {
    frame.finishedPlayed = false;
    beginRace();
  }
};

// The play-test hook: state a headless browser can read and assert on.
window.__crimson = {
  race,
  get state() {
    const pos = positions(race);
    return {
      phase: race.phase,
      lap: race.player.lap,
      totalLaps: TOTAL_LAPS,
      position: pos.get(race.player),
      speedKmh: Math.round(race.player.speed * 0.36),
      speed: Math.round(race.player.speed),
      progress: Math.round(race.player.progress),
      raceTimeMs: Math.round(race.raceTimeMs),
      bestLapMs: race.player.bestLapMs,
      lastLapMs: race.player.lastLapMs,
      lapTimes: race.player.lapTimes,
      finished: race.player.finished,
      results: race.results,
      cars: race.cars.map((c) => ({
        name: c.name,
        lap: c.lap,
        progress: Math.round(c.progress),
        finished: c.finished,
      })),
    };
  },
  start: beginRace,
};

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  // Staged screenshot: build the scene, render one frame, stop.
  view = applyShot(race, shot);
  view.w = 1280;
  view.h = 800;
  drawScene(ctx, race, view);
  updateHUD(race);
  if (minimap) drawMinimap(minimap, race);
  show(hud, true);
  show(titleScreen, false);
  if (race.phase === 'finished') showFinish();
} else {
  bindButtons();
  showTitle();
  requestAnimationFrame(frame);
}
