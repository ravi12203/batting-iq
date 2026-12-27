// Ball flight, camera projection and drawing.
// World: centimetres. Origin = batter's middle stump at ground level.
// +X towards the bowler, +Y the batter's off side (right of the view), +Z up.
import { CONFIG } from "./config.js";

const G = -981;
const R = CONFIG.ballRadiusCm;

export function lengthCall(bounceXcm) {
  const m = bounceXcm / 100;
  if (m < CONFIG.zones.fullMax) return "full";
  if (m < CONFIG.zones.goodMax) return "good";
  return "short";
}

const lerp = (a, b, f) => a + (b - a) * f;

/** Seeded random numbers (same seed -> same deliveries, e.g. Bowler of the Day). */
export function seededRandom(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) { h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => {                                   // mulberry32
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A delivery that pitches in the given zone ("full" | "good" | "short"). */
export function makeDelivery(cam, call, bands = CONFIG.bands, rng = Math.random, opts = {}) {
  const rand = (lo, hi) => lerp(lo, hi, rng());
  const [lo, hi] = ((bands ?? CONFIG.bands)[call] ?? CONFIG.bands[call]);
  return solve(cam, {
    call,
    speedKmh: rand(...(opts.speedKmh ?? CONFIG.speedKmh)),
    bounce: [rand(lo, hi) * 100, rand(...CONFIG.lineCm), R],
    swing: rand(...(opts.swingCm ?? CONFIG.swingCm)),
  });
}

/** Same release, speed, line and swing as d, but pitching mid-zone for `call`. */
export function sibling(cam, d, call) {
  const [lo, hi] = CONFIG.bands[call];
  return solve(cam, { call, speedKmh: d.speedKmh, bounce: [((lo + hi) / 2) * 100, d.bounce[1], R], swing: d.swing });
}

/** Where the ball is on the canvas at frame i (or null). */
export function ballOnCanvas(cam, d, i, view) {
  const M = matrixFor(cam, i);
  const s = i / cam.fps - cam.releaseTime;
  const X = posAt(d, s);
  const c = project(M, X), e = project(M, [X[0], X[1] + R, X[2]]);
  if (!c || !e) return null;
  return { x: view.ox + c[0] * view.scale, y: view.oy + c[1] * view.scale,
           r: Math.hypot(e[0] - c[0], e[1] - c[1]) * view.scale };
}

/** The ball's path on the canvas from release to frame i, as a fading line. */
export function drawTrail(ctx, cam, d, i, view, color = "255,255,255", width = 2.5) {
  const M = matrixFor(cam, i);
  const s1 = i / cam.fps - cam.releaseTime;
  if (s1 <= 0) return;
  const pts = [];
  for (let s = 0; s <= s1 + 1e-9; s += Math.max(s1 / 40, 0.002)) {
    const p = project(M, posAt(d, s));
    if (p) pts.push([view.ox + p[0] * view.scale, view.oy + p[1] * view.scale]);
  }
  if (pts.length < 2) return;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
  g.addColorStop(0, `rgba(${color},0.15)`);
  g.addColorStop(1, `rgba(${color},0.9)`);
  ctx.save();
  ctx.strokeStyle = g; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.restore();
}

/** Find the release velocity that hits the pitching point at the given speed. */
export function solve(cam, d) {
  const P0 = cam.release;
  const a = [CONFIG.dragCm, d.swing, G];
  const target = (d.speedKmh / 3.6) * 100;
  const v0At = (tb) => [0, 1, 2].map((k) => (d.bounce[k] - P0[k] - 0.5 * a[k] * tb * tb) / tb);
  const speed = (v) => Math.hypot(...v);
  let lo = 0.12, hi = 0.9;                  // speed falls as flight time grows
  for (let n = 0; n < 60; n++) {
    const mid = (lo + hi) / 2;
    if (speed(v0At(mid)) > target) lo = mid; else hi = mid;
  }
  const tb = (lo + hi) / 2;
  const v0 = v0At(tb);
  // After the bounce: lose some pace, keep line (seam movement ignored), rebound.
  const vin = [0, 1, 2].map((k) => v0[k] + a[k] * tb);
  const vout = [vin[0] * 0.86, vin[1] * 0.9, -vin[2] * 0.52];
  return { ...d, P0, a, v0, tb, vout };
}

/** Ball centre s seconds after release (s < 0: still in the hand). */
export function posAt(d, s) {
  if (s <= 0) return d.P0.slice();
  if (s <= d.tb) return [0, 1, 2].map((k) => d.P0[k] + d.v0[k] * s + 0.5 * d.a[k] * s * s);
  const u = s - d.tb;
  const ax = [CONFIG.dragCm * 0.5, 0, G];
  return [0, 1, 2].map((k) => d.bounce[k] + d.vout[k] * u + 0.5 * ax[k] * u * u);
}

/** Seconds after release at which the ball reaches distance x (cm), or null. */
export function timeAtX(d, x) {
  for (let s = 0; s < 2; s += 0.001) if (posAt(d, s)[0] <= x) return s;
  return null;
}

// ---------------------------------------------------------------- camera
export function makeCamera(json) {
  const P = {};
  for (const [k, v] of Object.entries(json.P)) P[+k] = v;
  return { ...json, P };
}

function project(M, X) {
  const w = M[8] * X[0] + M[9] * X[1] + M[10] * X[2] + M[11];
  if (w <= 1e-6) return null;
  return [
    (M[0] * X[0] + M[1] * X[1] + M[2] * X[2] + M[3]) / w,
    (M[4] * X[0] + M[5] * X[1] + M[6] * X[2] + M[7]) / w,
  ];
}

function matrixFor(cam, i) {
  return cam.P[Math.min(Math.max(i, cam.firstFrame), cam.lastFrame)];
}

// ---------------------------------------------------------------- drawing
let defaultColour = "red";
/** Ball colour used when drawBall isn't told one (set from the chosen match look). */
export function setBallColour(c) { defaultColour = BALL_COLOURS[c] ? c : "red"; }
/**
 * Draw the ball (and its shadow) for video frame i onto ctx.
 * view = { scale, ox, oy } maps footage pixels (1920x1080) to canvas pixels.
 */
export function drawBall(ctx, cam, d, i, view, opts = {}) {
  const t = i / cam.fps;
  const s = t - cam.releaseTime;
  // Before drawFrom the footage's own ball is still in the bowler's hand.
  if (i < (cam.drawFrom ?? cam.releaseTime * cam.fps - 2.5)) return;
  const M = matrixFor(cam, i);
  const toCanvas = (p) => [view.ox + p[0] * view.scale, view.oy + p[1] * view.scale];

  // ---- shadow on the ground (low evening sun)
  const sun = cam.sun;
  const X = posAt(d, s);
  if (!opts.ghost && X[2] > 0 && s > 0) {
    const k = X[2] / sun[2];
    const g = [X[0] - k * sun[0], X[1] - k * sun[1], 0];
    const along = [-sun[0], -sun[1]];
    const n = Math.hypot(...along); along[0] /= n; along[1] /= n;
    const across = [-along[1], along[0]];
    const stretch = 1 / Math.max(sun[2], 0.15);
    const fade = Math.max(0, Math.min(1, 1.25 - X[2] / 260)) * 0.5;
    if (fade > 0.02) {
      const pts = [];
      for (let a = 0; a < 20; a++) {
        const c = Math.cos((a / 20) * Math.PI * 2) * R * stretch * 1.15;
        const e = Math.sin((a / 20) * Math.PI * 2) * R * 1.15;
        const p = project(M, [g[0] + along[0] * c + across[0] * e, g[1] + along[1] * c + across[1] * e, 0]);
        if (!p) { pts.length = 0; break; }
        pts.push(toCanvas(p));
      }
      if (pts.length) {
        // Soft penumbra: draw the shape off-canvas and keep only its blurred
        // canvas shadow (works in Safari, unlike ctx.filter).
        const ballPx = project(M, X), edgePx = project(M, [X[0], X[1] + R, X[2]]);
        const rPx = ballPx && edgePx ? Math.hypot(edgePx[0] - ballPx[0], edgePx[1] - ballPx[1]) * view.scale : 3;
        const OFF = 100000;
        ctx.save();
        ctx.shadowColor = `rgba(24, 17, 6, ${fade})`;
        ctx.shadowBlur = Math.max(2, rPx * 0.9);
        ctx.shadowOffsetX = OFF;
        ctx.fillStyle = "#000";
        ctx.beginPath();
        pts.forEach(([x, y], j) => (j ? ctx.lineTo(x - OFF, y) : ctx.moveTo(x - OFF, y)));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // ---- the ball: a continuous smear over the shutter interval, then the ball itself
  const at = (tt) => {
    const Xj = posAt(d, tt);
    const c = project(M, Xj), e = project(M, [Xj[0], Xj[1] + R, Xj[2]]);
    if (!c || !e) return null;
    const [x, y] = toCanvas(c);
    return { x, y, r: Math.max(Math.hypot(e[0] - c[0], e[1] - c[1]) * view.scale, 0.8) };
  };
  const now = at(s);
  if (!now) return;
  const was = s > 0 ? at(Math.max(0, s - CONFIG.shutter)) : null;
  if (was && Math.hypot(now.x - was.x, now.y - was.y) > 0.6) {
    const grad = ctx.createLinearGradient(was.x, was.y, now.x, now.y);
    const mid = (BALL_COLOURS[opts.colour ?? defaultColour] ?? BALL_COLOURS.red)[2];
    grad.addColorStop(0, `rgba(${mid}, 0)`);
    grad.addColorStop(1, `rgba(${mid}, 0.55)`);
    ctx.strokeStyle = grad;
    ctx.lineCap = "round";
    ctx.lineWidth = now.r * 1.8;
    ctx.beginPath();
    ctx.moveTo(was.x, was.y);
    ctx.lineTo(now.x, now.y);
    ctx.stroke();
  }
  if (opts.ghost) ctx.globalAlpha = 0.55;
  paintBall(ctx, now.x, now.y, now.r, opts.colour ?? defaultColour);
  ctx.globalAlpha = 1;
}

// Ball colours, lit by a low sun from the viewer's left: [highlight, light, mid, dark, seam]
export const BALL_COLOURS = {
  red:   ["226,128,100", "170,38,32", "116,18,17", "78,12,11", "240,214,190"],
  pink:  ["255,196,214", "236,92,150", "176,44,100", "112,24,66", "255,240,246"],
  white: ["255,255,255", "236,236,230", "196,196,188", "128,128,120", "120,140,120"],
};

function paintBall(ctx, x, y, r, colour = "red") {
  // Soft edge so it sits in the slightly soft footage.
  const [hi, li, mid, dark, seam] = BALL_COLOURS[colour] ?? BALL_COLOURS.red;
  const g = ctx.createRadialGradient(x - r * 0.45, y - r * 0.35, r * 0.05, x, y, r * 1.15);
  g.addColorStop(0, `rgba(${hi}, 1)`);
  g.addColorStop(0.3, `rgba(${li}, 1)`);
  g.addColorStop(0.68, `rgba(${mid}, 1)`);
  g.addColorStop(0.84, `rgba(${dark}, 0.9)`);
  g.addColorStop(1, `rgba(${dark}, 0)`);
  ctx.__seam = seam;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.15, 0, Math.PI * 2);
  ctx.fill();
  if (r > 4) {                                 // hint of the seam when big enough
    ctx.strokeStyle = `rgba(${ctx.__seam ?? "240,214,190"}, 0.3)`;
    ctx.lineWidth = Math.max(0.6, r * 0.09);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.22, r * 0.86, 0.35, -1.2, 1.2);
    ctx.stroke();
  }
}
