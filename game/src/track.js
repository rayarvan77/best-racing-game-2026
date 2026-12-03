// track.js — the Crimson Circuit: a closed loop built from a Catmull-Rom
// spline through hand-placed control points. The spline is sampled into a
// dense polyline (one job: know where the road is, everywhere).
//
// World units are pixels on a 3400 x 2300 course. The road is 180 px wide.
// Everything about laps, walls and AI steering is measured against the
// sampled centreline, so the track never needs a tile map.

export const TRACK_HALF_WIDTH = 90;
export const TRACK_SAMPLES_PER_SEGMENT = 110;

// Hand-designed control points: a long start straight, a fast right-hand
// sweeper, a tight S in the north, and a hairpin down the west side.
export const CONTROL_POINTS = [
  { x: 700, y: 1700 },
  { x: 1600, y: 1850 },
  { x: 2500, y: 1750 },
  { x: 2950, y: 1300 },
  { x: 3000, y: 800 },
  { x: 2600, y: 450 },
  { x: 1900, y: 350 },
  { x: 1500, y: 650 },
  { x: 1100, y: 400 },
  { x: 600, y: 550 },
  { x: 400, y: 1000 },
  { x: 450, y: 1500 },
];

/** Small deterministic PRNG (mulberry32) for anything that needs a seed. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Sample the closed spline into a dense centreline with per-point data. */
export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < TRACK_SAMPLES_PER_SEGMENT; k++) {
      samples.push(catmullRom(p0, p1, p2, p3, k / TRACK_SAMPLES_PER_SEGMENT));
    }
  }
  // Tangents, cumulative length and a smoothed curvature per sample.
  let length = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const seg = Math.hypot(dx, dy);
    a.tx = dx / (seg || 1);
    a.ty = dy / (seg || 1);
    a.angle = Math.atan2(dy, dx);
    a.s = length;
    a.seg = seg;
    length += seg;
  }
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 6 + samples.length) % samples.length];
    const next = samples[(i + 6) % samples.length];
    let d = next.angle - prev.angle;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    samples[i].curvature = d / 12; // radians of heading change per sample
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of samples) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    samples,
    count: samples.length,
    length,
    halfWidth: TRACK_HALF_WIDTH,
    bounds: { minX, minY, maxX, maxY },
    startIndex: 0,
  };
}

/** Index of the centreline sample nearest (x, y), searching around a hint. */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  let best = hint | 0;
  let bestD2 = Infinity;
  // Coarse sweep every 8th sample, then refine around the winner.
  for (let i = 0; i < count; i += 8) {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  for (let off = -10; off <= 10; off++) {
    const i = (best + off + count) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const s = samples[best];
  const dx = x - s.x;
  const dy = y - s.y;
  // Signed lateral offset: positive is to the left of travel.
  const lateral = -dx * s.ty + dy * s.tx;
  return { index: best, dist: Math.sqrt(bestD2), lateral, sample: s };
}

/** Centreline point a given number of samples ahead of an index (wraps). */
export function sampleAhead(track, index, ahead) {
  const i = (((index + ahead) % track.count) + track.count) % track.count;
  return track.samples[i];
}

/** Largest |curvature| over the next `ahead` samples: how sharp the road gets. */
export function maxCurvatureAhead(track, index, ahead) {
  let m = 0;
  for (let k = 0; k < ahead; k++) {
    const c = Math.abs(track.samples[(index + k) % track.count].curvature);
    if (c > m) m = c;
  }
  return m;
}
