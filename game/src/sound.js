// sound.js — every sound is synthesized with WebAudio: an engine hum whose
// pitch follows the speed, a scrape noise for the wall, beeps for the
// countdown and a little fanfare at the finish. No sound files, no network.

export function createSound() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let noiseBuffer = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    const len = ctx.sampleRate * 0.5;
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function beep(freq, dur, when, type, vol) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    /** Call once from a user gesture; browsers block audio before that. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    setMuted(m) {
      muted = m;
      if (engineGain) engineGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    /** Engine pitch follows speed; silent when the car is parked. */
    engine(speed, racing) {
      if (!ensure() || muted) return;
      if (ctx.state === 'suspended') return;
      const target = racing ? 0.03 + Math.min(0.09, (speed / 620) * 0.09) : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + (speed / 620) * 165, ctx.currentTime, 0.08);
    },
    scrape() {
      if (!ensure() || muted) return;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1400;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      src.stop(ctx.currentTime + 0.2);
    },
    count(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.22, 0, 'square', 0.15);
    },
    lap() {
      beep(660, 0.12, 0, 'sine', 0.2);
      beep(880, 0.2, 0.12, 'sine', 0.2);
    },
    finish() {
      beep(523, 0.18, 0, 'triangle', 0.22);
      beep(659, 0.18, 0.16, 'triangle', 0.22);
      beep(784, 0.18, 0.32, 'triangle', 0.22);
      beep(1047, 0.4, 0.48, 'triangle', 0.22);
    },
  };
}
