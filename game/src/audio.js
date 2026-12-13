// audio.js — procedural WebAudio sound for Emberfall. No audio files:
// every sound is synthesized, so the game stays a handful of text files.
// The context is created on the first user gesture (browser policy) and
// the whole kit can be muted with M or the speaker button.

let ctx = null;
let master = null;
let muted = false;
let emberCombo = 0;
let comboTimer = 0;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  startAmbience();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type, gain, slideTo) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noiseBurst(dur, gain, filterFreq) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t);
}

// A low drone plus random lantern crackles, quiet enough to forget.
function startAmbience() {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 55;
  g.gain.value = 0.035;
  osc.connect(g).connect(master);
  osc.start();
  const crackle = () => {
    if (!muted) noiseBurst(0.03, 0.012, 3200);
    setTimeout(crackle, 240 + Math.random() * 1400);
  };
  setTimeout(crackle, 600);
}

export function soundStep() {
  noiseBurst(0.05, 0.05, 700);
}

export function soundBump() {
  tone(90, 0.12, 'sine', 0.16, 55);
  noiseBurst(0.06, 0.08, 400);
}

// Ember chimes climb a pentatonic ladder while you keep collecting.
export function soundEmber() {
  const now = performance.now();
  emberCombo = now - comboTimer < 1600 ? Math.min(emberCombo + 1, 11) : 0;
  comboTimer = now;
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
  const freq = scale[emberCombo % scale.length] * (emberCombo >= scale.length ? 2 : 1);
  tone(freq, 0.32, 'sine', 0.14);
  tone(freq * 2, 0.18, 'sine', 0.05);
}

export function soundKey() {
  tone(1318.5, 0.16, 'triangle', 0.14);
  setTimeout(() => tone(1760, 0.28, 'triangle', 0.14), 90);
}

export function soundGate() {
  noiseBurst(0.5, 0.16, 300);
  tone(65, 0.55, 'sawtooth', 0.05, 49);
}

export function soundFlask() {
  tone(392, 0.2, 'sine', 0.12, 587.33);
}

export function soundSnuffer() {
  noiseBurst(0.45, 0.2, 2400);
  tone(220, 0.4, 'sawtooth', 0.05, 110);
}

export function soundClear() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    setTimeout(() => tone(f, 0.5, 'triangle', 0.15), i * 130);
  });
}

export function soundOut() {
  tone(330, 0.9, 'sine', 0.14, 82);
  noiseBurst(0.7, 0.1, 900);
}
