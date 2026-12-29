// Short synthesised sounds, so the repo needs no audio files.
import { settings } from './store.js';

let ctx;
function audio() {
  if (!settings.sound) return null;
  try {
    ctx ||= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx.state === 'closed' ? null : ctx;
  } catch { return null; }
}

/** A piece being set down: a filtered click plus a short woody body. */
function knock(freq, gain, when = 0) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + when;
  const buf = ac.createBuffer(1, ac.sampleRate * 0.05, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.14));
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  Object.assign(bp, { type: 'bandpass' });
  bp.frequency.value = freq * 5;
  bp.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(bp).connect(g).connect(ac.destination);
  src.start(t);
  tone(freq, gain * 0.8, 0.09, when);
}
function tone(freq, gain, len, when = 0, type = 'sine') {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + when;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + len);
}

export const sounds = {
  move: () => knock(240, 0.35),
  capture: () => { knock(190, 0.5); knock(300, 0.3, 0.055); },
  check: () => { knock(240, 0.35); tone(720, 0.09, 0.28, 0.05, 'triangle'); },
  good: () => { tone(660, 0.1, 0.18, 0, 'triangle'); tone(990, 0.1, 0.3, 0.1, 'triangle'); },
  bad: () => tone(170, 0.16, 0.24, 0, 'triangle'),
  low: () => { tone(880, 0.1, 0.12, 0, 'triangle'); tone(880, 0.1, 0.12, 0.18, 'triangle'); },
  end: () => { tone(392, 0.1, 0.35, 0, 'triangle'); tone(523, 0.1, 0.35, 0.14, 'triangle'); tone(659, 0.1, 0.6, 0.28, 'triangle'); },
};
