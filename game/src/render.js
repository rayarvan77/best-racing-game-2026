// render.js — everything the eye sees: the grass, the road with its
// red-and-white curbs, the checkered start line, the four cars, skid marks,
// sparks and speed lines. The HUD text lives in the DOM; this file draws
// the world onto the canvas and the minimap onto its own small canvas.

import { mulberry32 } from './track.js';
import { formatTime, positions, TOTAL_LAPS } from './game.js';

const GRASS_A = '#3f8f3a';
const GRASS_B = '#377f33';
const ASPHALT = '#3a3f46';
const ASPHALT_EDGE = '#2c3036';

/** Deterministic decoration: trees and grass patches, seeded once. */
function buildDecor(track) {
  const rng = mulberry32(20261202);
  const trees = [];
  const patches = [];
  const { minX, minY, maxX, maxY } = track.bounds;
  for (let i = 0; i < 260; i++) {
    const x = minX - 120 + rng() * (maxX - minX + 240);
    const y = minY - 120 + rng() * (maxY - minY + 240);
    let d = Infinity;
    for (let k = 0; k < track.count; k += 12) {
      const s = track.samples[k];
      const dd = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (dd < d) d = dd;
    }
    if (Math.sqrt(d) < track.halfWidth + 70) continue;
    if (rng() < 0.55) trees.push({ x, y, r: 16 + rng() * 14 });
    else patches.push({ x, y, r: 30 + rng() * 70 });
  }
  return { trees, patches };
}

let decorCache = null;
function decor(track) {
  if (!decorCache || decorCache.track !== track) decorCache = { track, ...buildDecor(track) };
  return decorCache;
}

function pathOf(ctx, points, closed) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  if (closed) ctx.closePath();
}

/** Left/right edge polylines of the road, for curbs and edge lines. */
function edgeLines(track) {
  const left = [];
  const right = [];
  for (const s of track.samples) {
    left.push({ x: s.x - s.ty * track.halfWidth, y: s.y + s.tx * track.halfWidth });
    right.push({ x: s.x + s.ty * track.halfWidth, y: s.y - s.tx * track.halfWidth });
  }
  return { left, right };
}

function drawTrack(ctx, race) {
  const track = race.track;
  const { left, right } = edgeLines(track);

  // Curbs: alternating red and white dashes along both edges.
  ctx.lineCap = 'butt';
  for (let side = 0; side < 2; side++) {
    const edge = side === 0 ? left : right;
    for (let i = 0; i < track.count; i += 12) {
      ctx.strokeStyle = (i / 12) % 2 === 0 ? '#e03131' : '#f8f9fa';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(edge[i].x, edge[i].y);
      const j = (i + 12) % track.count;
      ctx.lineTo(edge[j].x, edge[j].y);
      ctx.stroke();
    }
  }

  // Asphalt.
  ctx.strokeStyle = ASPHALT;
  ctx.lineWidth = track.halfWidth * 2;
  ctx.lineJoin = 'round';
  pathOf(ctx, track.samples, true);
  ctx.stroke();

  // Edge lines and a faint centre dash.
  ctx.strokeStyle = ASPHALT_EDGE;
  ctx.lineWidth = 4;
  pathOf(ctx, left, true);
  ctx.stroke();
  pathOf(ctx, right, true);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 5;
  ctx.setLineDash([34, 46]);
  pathOf(ctx, track.samples, true);
  ctx.stroke();
  ctx.setLineDash([]);

  drawStartLine(ctx, race);
}

function drawStartLine(ctx, race) {
  const track = race.track;
  const s = track.samples[track.startIndex];
  const nx = -s.ty;
  const ny = s.tx;
  const half = track.halfWidth;
  const rows = 2;
  const cols = 8;
  const cellW = (half * 2) / cols;
  const cellH = 14;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const on = (r + c) % 2 === 0;
      ctx.fillStyle = on ? '#111111' : '#f8f9fa';
      const lx = s.x + nx * (-half + c * cellW) + s.tx * (r * cellH - rows * cellH / 2);
      const ly = s.y + ny * (-half + c * cellW) + s.ty * (r * cellH - rows * cellH / 2);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(s.angle);
      ctx.fillRect(0, 0, cellW + 1, cellH + 1);
      ctx.restore();
    }
  }
}

function drawCar(ctx, car, isPlayer) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, -17, -9, 38, 20, 6);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#141414';
  ctx.fillRect(-13, -11, 9, 5);
  ctx.fillRect(6, -11, 9, 5);
  ctx.fillRect(-13, 6, 9, 5);
  ctx.fillRect(6, 6, 9, 5);
  // Body: a long nose, a cabin, a spoiler — a silhouette, not a box.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.lineTo(13, -8);
  ctx.lineTo(-12, -9);
  ctx.lineTo(-17, -6);
  ctx.lineTo(-17, 6);
  ctx.lineTo(-12, 9);
  ctx.lineTo(13, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = car.accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Cabin + stripe.
  ctx.fillStyle = '#1c2430';
  roundRect(ctx, -6, -6, 11, 12, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(8, -2, 6, 4);
  // Spoiler.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-19, -10, 3, 20);
  if (isPlayer) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  // Name tag over rivals.
  if (!isPlayer) {
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(car.name, car.x + 1, car.y - 27);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.name, car.x, car.y - 28);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSkids(ctx, race) {
  ctx.save();
  ctx.strokeStyle = 'rgba(20,20,20,0.35)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const car of race.cars) {
    const marks = car.skid;
    for (let i = 1; i < marks.length; i++) {
      if (marks[i].t > 4) continue;
      ctx.globalAlpha = Math.max(0, 0.5 - marks[i].t * 0.1);
      ctx.beginPath();
      ctx.moveTo(marks[i - 1].x, marks[i - 1].y);
      ctx.lineTo(marks[i].x, marks[i].y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSparks(ctx, race) {
  for (const s of race.sparks) {
    ctx.fillStyle = `rgba(255,200,60,${Math.max(0, 1 - s.t * 2)})`;
    ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
  }
}

function drawSpeedLines(ctx, race, view) {
  const player = race.player;
  if (player.speed < 430 || view.mode !== 'follow') return;
  const strength = Math.min(1, (player.speed - 430) / 190);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.35 * strength})`;
  ctx.lineWidth = 2;
  const cx = view.w / 2;
  const cy = view.h / 2;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.35;
    const r1 = 300 + (i % 3) * 40;
    const r2 = r1 + 50 + player.speed * 0.06;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBanner(ctx, race, view) {
  if (race.phase === 'countdown') {
    const shown = race.countdownShown;
    const text = shown > 0 ? String(shown) : 'GO!';
    ctx.font = 'bold 120px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(text, view.w / 2 + 4, view.h / 2 + 4);
    ctx.fillStyle = shown > 0 ? '#ffd43b' : '#51cf66';
    ctx.fillText(text, view.w / 2, view.h / 2);
  } else if (race.phase === 'racing' && race.raceTimeMs < race.messageUntil && race.message) {
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(race.message, view.w / 2 + 3, view.h / 2 - 120 + 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(race.message, view.w / 2, view.h / 2 - 120);
  }
}

/**
 * Draw the world. `view` is {mode: 'follow'|'overview', w, h, scale?}.
 * Follow mode centres the camera on the player; overview fits the whole
 * circuit in frame (the cover shot).
 */
export function drawScene(ctx, race, view) {
  const { w, h } = view;
  const d = decor(race.track);
  ctx.save();
  ctx.clearRect(0, 0, w, h);

  let scale;
  let ox;
  let oy;
  if (view.mode === 'overview') {
    const b = race.track.bounds;
    const pad = 130;
    scale = Math.min((w - 40) / (b.maxX - b.minX + pad * 2), (h - 40) / (b.maxY - b.minY + pad * 2));
    ox = w / 2 - ((b.minX + b.maxX) / 2) * scale;
    oy = h / 2 - ((b.minY + b.maxY) / 2) * scale;
  } else {
    scale = view.scale || 0.82;
    ox = w / 2 - race.player.x * scale;
    oy = h / 2 - race.player.y * scale;
  }
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // Grass.
  const b = race.track.bounds;
  ctx.fillStyle = GRASS_A;
  ctx.fillRect(b.minX - 400, b.minY - 400, b.maxX - b.minX + 800, b.maxY - b.minY + 800);
  ctx.fillStyle = GRASS_B;
  for (const p of d.patches) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Trees.
  for (const t of d.trees) {
    ctx.fillStyle = '#2b6b2a';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#35853a';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }

  drawTrack(ctx, race);
  drawSkids(ctx, race);
  for (const car of race.cars) drawCar(ctx, car, car.isPlayer);
  drawSparks(ctx, race);
  ctx.restore();

  drawSpeedLines(ctx, race, view);
  drawBanner(ctx, race, view);
}

/** The minimap: whole circuit, dots for the four cars. */
export function drawMinimap(canvas, race) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const b = race.track.bounds;
  const pad = 14;
  const scale = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxY - b.minY));
  const ox = w / 2 - ((b.minX + b.maxX) / 2) * scale;
  const oy = h / 2 - ((b.minY + b.maxY) / 2) * scale;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#e9ecef';
  ctx.lineWidth = 5 / scale;
  ctx.lineJoin = 'round';
  pathOf(ctx, race.track.samples, true);
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(car.x, car.y, (car.isPlayer ? 11 : 8) / scale, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 / scale;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Write the live numbers into the HUD DOM. */
export function updateHUD(race) {
  const player = race.player;
  const pos = positions(race).get(player);
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  set('hud-lap', `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`);
  set('hud-pos', `${pos}${ordinalSuffix(pos)}`);
  set('hud-speed', `${Math.round((player.speed * 0.36) | 0)}`);
  set('hud-time', formatTime(race.raceTimeMs));
  set('hud-best', player.bestLapMs ? formatTime(player.bestLapMs) : '--:--.---');
  set('hud-last', player.lastLapMs ? formatTime(player.lastLapMs) : '--:--.---');
  const msg = document.getElementById('hud-msg');
  if (msg) {
    const show = race.phase === 'racing' && race.raceTimeMs < race.messageUntil && race.message;
    msg.textContent = show ? race.message : '';
    msg.style.display = show ? 'block' : 'none';
  }
}

function ordinalSuffix(n) {
  if (n === 1) return 'st';
  if (n === 2) return 'nd';
  if (n === 3) return 'rd';
  return 'th';
}
