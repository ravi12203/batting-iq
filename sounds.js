// Game sounds, synthesised with the Web Audio API (no audio files, no licences).
let ac = null;
let enabled = true;

export function setSound(on) { enabled = on; }
export function soundOn() { return enabled; }

/** Call from a tap/click: browsers only allow audio to start after a user gesture. */
export function unlockAudio() {
  try {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
  } catch { ac = null; }
}

function noiseBuffer(seconds) {
  const n = Math.floor(ac.sampleRate * seconds);
  const b = ac.createBuffer(1, n, ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function env(node, t0, attack, hold, release, peak) {
  node.gain.setValueAtTime(0.0001, t0);
  node.gain.exponentialRampToValueAtTime(peak, t0 + attack);
  node.gain.setValueAtTime(peak, t0 + attack + hold);
  node.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
}

/** Willow on leather: a bright crack. strength 0..1 */
function crack(t0, strength = 1) {
  const src = ac.createBufferSource(); src.buffer = noiseBuffer(0.12);
  const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 1.4;
  const g = ac.createGain(); env(g, t0, 0.002, 0.004, 0.07, 0.9 * strength);
  src.connect(bp).connect(g).connect(ac.destination); src.start(t0); src.stop(t0 + 0.13);
  const o = ac.createOscillator(); o.type = "triangle";
  o.frequency.setValueAtTime(1350, t0); o.frequency.exponentialRampToValueAtTime(700, t0 + 0.06);
  const og = ac.createGain(); env(og, t0, 0.001, 0.003, 0.06, 0.5 * strength);
  o.connect(og).connect(ac.destination); o.start(t0); o.stop(t0 + 0.08);
}

/** Crowd: filtered noise swelling and fading. */
function crowd(t0, seconds, loud = 0.35, bright = 1200) {
  const src = ac.createBufferSource(); src.buffer = noiseBuffer(seconds + 0.2);
  const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = bright; bp.Q.value = 0.6;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(loud, t0 + seconds * 0.25);
  g.gain.exponentialRampToValueAtTime(loud * 0.6, t0 + seconds * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  // a slow wobble so it sounds like many voices, not hiss
  const lfo = ac.createOscillator(); lfo.frequency.value = 5.5;
  const lg = ac.createGain(); lg.gain.value = loud * 0.25;
  lfo.connect(lg).connect(g.gain);
  src.connect(bp).connect(lp).connect(g).connect(ac.destination);
  src.start(t0); src.stop(t0 + seconds + 0.2); lfo.start(t0); lfo.stop(t0 + seconds + 0.2);
}

/** Stumps and bails: a few hollow wooden knocks. */
function stumps(t0) {
  [0, 0.045, 0.11, 0.19].forEach((dt, k) => {
    const o = ac.createOscillator(); o.type = "square";
    o.frequency.setValueAtTime([620, 880, 540, 760][k], t0 + dt);
    o.frequency.exponentialRampToValueAtTime(260, t0 + dt + 0.07);
    const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 3;
    const g = ac.createGain(); env(g, t0 + dt, 0.002, 0.005, 0.08, 0.28 - k * 0.05);
    o.connect(f).connect(g).connect(ac.destination); o.start(t0 + dt); o.stop(t0 + dt + 0.12);
  });
}

function tone(t0, freq, dur, peak = 0.18, type = "sine") {
  const o = ac.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = ac.createGain(); env(g, t0, 0.01, dur * 0.4, dur * 0.6, peak);
  o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + dur + 0.05);
}

export function play(name) {
  if (!enabled || !ac) return;
  const t = ac.currentTime + 0.01;
  switch (name) {
    case "six": crack(t, 1); crowd(t + 0.05, 2.2, 0.5, 1300); break;
    case "four": crack(t, 0.9); crowd(t + 0.05, 1.6, 0.36, 1150); break;
    case "runs": crack(t, 0.55); break;
    case "dot": crack(t, 0.3); break;
    case "out": stumps(t); crowd(t + 0.1, 1.3, 0.22, 520); break;
    case "early": tone(t, 1320, 0.12, 0.12, "triangle"); tone(t + 0.07, 1760, 0.14, 0.1, "triangle"); break;
    case "right": tone(t, 880, 0.12, 0.12); tone(t + 0.09, 1320, 0.16, 0.12); break;
    case "wrong": tone(t, 220, 0.22, 0.12, "sawtooth"); break;
    case "win": crowd(t, 2.6, 0.5, 1300); [660, 880, 1100, 1320].forEach((f, k) => tone(t + k * 0.11, f, 0.25, 0.12, "triangle")); break;
    case "lose": crowd(t, 1.4, 0.2, 450); tone(t, 330, 0.5, 0.1); tone(t + 0.2, 262, 0.6, 0.1); break;
  }
}
