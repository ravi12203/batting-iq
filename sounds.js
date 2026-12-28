// Game sounds, synthesised with the Web Audio API (no audio files, no licences), and a commentator
// voice from the phone's own speech engine.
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
  if (speechOn && !speechWarm && "speechSynthesis" in window) {
    speechWarm = true;
    try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch {}
  }
}

// ---- commentator: the phone's own voice (no recordings). Prefers Indian, then British/Australian English.
let speechOn = false, speechWarm = false, voice = null;
export function setCommentary(on) { speechOn = !!on; }
function pickVoice() {
  const vs = ("speechSynthesis" in window ? speechSynthesis.getVoices() : []).filter((v) => /^en[-_]/i.test(v.lang));
  const norm = (v) => v.lang.replace("_", "-").toLowerCase();
  for (const lang of ["en-in", "en-gb", "en-au", "en-za", "en-ie", "en-us"]) {
    const list = vs.filter((v) => norm(v) === lang);
    const best = list.find((v) => /enhanced|premium/i.test(v.name)) ?? list.find((v) => v.localService) ?? list[0];
    if (best) return best;
  }
  return vs[0] ?? null;
}
if ("speechSynthesis" in window) speechSynthesis.addEventListener?.("voiceschanged", () => { voice = null; });
/** Say a short commentary line (respects the Sound switch). */
export function say(text, { rate = 1.08, pitch = 1.1, delayMs = 0 } = {}) {
  if (!enabled || !speechOn || !("speechSynthesis" in window)) return;
  const go = () => {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      voice ??= pickVoice();
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en-GB";
      u.rate = rate; u.pitch = pitch; u.volume = 1;
      speechSynthesis.speak(u);
    } catch {}
  };
  delayMs ? setTimeout(go, delayMs) : go();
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

/** Roar: band-limited noise that swells, holds and fades (the stadium bed). */
function roar(t0, seconds, loud, lo = 260, hi = 2400) {
  const src = ac.createBufferSource(); src.buffer = noiseBuffer(seconds + 0.3);
  const hp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = lo;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = hi;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(loud, t0 + Math.min(0.35, seconds * 0.2));
  g.gain.setValueAtTime(loud, t0 + seconds * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  src.connect(hp).connect(lp).connect(g).connect(ac.destination);
  src.start(t0); src.stop(t0 + seconds + 0.3);
}

/** Many voices: sawtooth "throats" through two vowel formants, pitch rising (cheer) or falling (groan). */
function voices(t0, seconds, loud, mood = "cheer", count = 26) {
  const [f1, f2] = mood === "cheer" ? [780, 1250] : [470, 820];        // "aah!" vs "ohh…"
  const bus = ac.createGain(); bus.gain.value = 1; bus.connect(ac.destination);
  for (let i = 0; i < count; i++) {
    const st = t0 + Math.random() * 0.35, dur = seconds * (0.45 + Math.random() * 0.45);
    const f0 = Math.random() < 0.6 ? 105 + Math.random() * 85 : 190 + Math.random() * 150;   // men; women and kids
    const o = ac.createOscillator(); o.type = "sawtooth";
    if (mood === "cheer") {
      o.frequency.setValueAtTime(f0 * 0.85, st);
      o.frequency.linearRampToValueAtTime(f0 * 1.3, st + 0.22 + Math.random() * 0.15);
      o.frequency.linearRampToValueAtTime(f0 * 1.05, st + dur);
    } else {
      o.frequency.setValueAtTime(f0 * 1.15, st);
      o.frequency.linearRampToValueAtTime(f0 * 0.72, st + dur);
    }
    const vib = ac.createOscillator(); vib.frequency.value = 4.5 + Math.random() * 3;
    const vg = ac.createGain(); vg.gain.value = f0 * 0.035; vib.connect(vg).connect(o.frequency);
    const a = ac.createBiquadFilter(); a.type = "bandpass"; a.frequency.value = f1 * (0.9 + Math.random() * 0.2); a.Q.value = 5;
    const b = ac.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = f2 * (0.9 + Math.random() * 0.2); b.Q.value = 6;
    const g = ac.createGain(); env(g, st, 0.08, dur * 0.45, dur * 0.5, loud * (0.6 + Math.random() * 0.6));
    o.connect(a).connect(g); o.connect(b).connect(g); g.connect(bus);
    o.start(st); o.stop(st + dur + 0.1); vib.start(st); vib.stop(st + dur + 0.1);
  }
}

/** Applause: lots of tiny noise bursts at random moments. */
function claps(t0, seconds, perSecond = 35, loud = 0.25) {
  const buf = noiseBuffer(0.03);
  const n = Math.round(seconds * perSecond);
  for (let i = 0; i < n; i++) {
    const st = t0 + Math.random() * seconds * (0.4 + 0.6 * Math.random());   // denser early on
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1400 + Math.random() * 1800; f.Q.value = 0.9;
    const g = ac.createGain(); env(g, st, 0.001, 0.003, 0.018, loud * (0.4 + Math.random() * 0.6));
    src.connect(f).connect(g).connect(ac.destination); src.start(st); src.stop(st + 0.03);
  }
}

/** Wolf whistle from the stands. */
function whistle(t0, loud = 0.07) {
  const o = ac.createOscillator(); o.type = "sine";
  o.frequency.setValueAtTime(1900, t0); o.frequency.exponentialRampToValueAtTime(3000, t0 + 0.22);
  o.frequency.setValueAtTime(2300, t0 + 0.34); o.frequency.exponentialRampToValueAtTime(1700, t0 + 0.75);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(loud, t0 + 0.04);
  g.gain.setValueAtTime(loud, t0 + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.27);
  g.gain.setValueAtTime(0.0001, t0 + 0.33); g.gain.exponentialRampToValueAtTime(loud, t0 + 0.37);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.78);
  o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + 0.8);
}

/** The crowd for a moment: cheer (boundary, win) or groan (out, loss). */
function crowd(t0, seconds, loud = 0.35, mood = "cheer") {
  roar(t0, seconds, loud * 0.5, mood === "cheer" ? 260 : 160, mood === "cheer" ? 2400 : 1000);
  voices(t0, seconds, loud * 0.09, mood, mood === "cheer" ? 26 : 16);
  if (mood === "cheer") claps(t0 + 0.15, seconds * 0.9, 36, loud * 0.6);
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
    case "six": crack(t, 1); crowd(t + 0.05, 2.8, 0.55); whistle(t + 0.6); break;
    case "four": crack(t, 0.9); crowd(t + 0.05, 2.1, 0.42); break;
    case "runs": crack(t, 0.55); break;
    case "dot": crack(t, 0.3); break;
    case "out": stumps(t); crowd(t + 0.12, 1.8, 0.32, "groan"); break;
    case "early": tone(t, 1320, 0.12, 0.12, "triangle"); tone(t + 0.07, 1760, 0.14, 0.1, "triangle"); break;
    case "right": tone(t, 880, 0.12, 0.12); tone(t + 0.09, 1320, 0.16, 0.12); break;
    case "wrong": tone(t, 220, 0.22, 0.12, "sawtooth"); break;
    case "win": crowd(t, 3, 0.55); whistle(t + 0.8); [660, 880, 1100, 1320].forEach((f, k) => tone(t + k * 0.11, f, 0.25, 0.12, "triangle")); break;
    case "lose": crowd(t, 1.6, 0.25, "groan"); tone(t, 330, 0.5, 0.1); tone(t + 0.2, 262, 0.6, 0.1); break;
  }
}
