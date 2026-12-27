// Top view + side view of one delivery, batter on the left, bowler on the right.
import { CONFIG } from "./config.js";
import { posAt } from "./ball.js";

const PITCH_M = 20.12, HALF_W = 1.525;

export function pitchMapSVG(d, flightSeen, opts = {}) {
  const W = 1000, padL = 62, padR = 20;
  const mapW = W - padL - padR;
  const x = (cm) => padL + (cm / 100 / PITCH_M) * mapW;
  const topH = 150, topY = 34;                       // top view band
  const y = (cm) => topY + topH / 2 + (cm / 100 / (HALF_W * 1.4)) * (topH / 2); // + = off side, drawn down
  const sideY0 = topY + topH + 46, sideH = 130;      // side view band (height 0..2.6 m)
  const z = (cm) => sideY0 + sideH - (cm / 100 / 2.6) * sideH;

  const zf = CONFIG.zones.fullMax * 100, zg = CONFIG.zones.goodMax * 100;
  const parts = [];
  const add = (s) => parts.push(s);

  // zones across both views
  const zones = [
    [0, zf, "full", "FULL"],
    [zf, zg, "good", "GOOD"],
    [zg, PITCH_M * 100, "short", "SHORT"],
  ];
  for (const [a, b, cls, label] of zones) {
    add(`<rect class="zone ${cls}" x="${x(a)}" y="${topY}" width="${x(b) - x(a)}" height="${topH}"/>`);
    add(`<rect class="zone ${cls} faint" x="${x(a)}" y="${sideY0}" width="${x(b) - x(a)}" height="${sideH}"/>`);
    add(`<text class="zlabel ${cls}" x="${(x(a) + x(Math.min(b, 1400))) / 2}" y="${topY - 8}">${label}</text>`);
  }
  // pitch outline, creases, stumps
  add(`<rect class="pitch" x="${x(0)}" y="${y(-HALF_W * 100)}" width="${x(PITCH_M * 100) - x(0)}" height="${y(HALF_W * 100) - y(-HALF_W * 100)}"/>`);
  for (const cx of [122, PITCH_M * 100 - 122]) add(`<line class="crease" x1="${x(cx)}" y1="${y(-183)}" x2="${x(cx)}" y2="${y(183)}"/>`);
  for (const sx of [0, PITCH_M * 100]) add(`<rect class="stumps" x="${x(sx) - 2.5}" y="${y(-11.4)}" width="5" height="${y(11.4) - y(-11.4)}"/>`);
  add(`<text class="axis" x="${padL - 8}" y="${y(-120)}" text-anchor="end">LEG</text>`);
  add(`<text class="axis" x="${padL - 8}" y="${y(130)}" text-anchor="end">OFF</text>`);
  // metre ticks
  for (let m = 0; m <= 20; m += 2) {
    add(`<line class="tick" x1="${x(m * 100)}" y1="${sideY0 + sideH}" x2="${x(m * 100)}" y2="${sideY0 + sideH + 6}"/>`);
    add(`<text class="tickl" x="${x(m * 100)}" y="${sideY0 + sideH + 28}">${m}${m === 0 ? " m" : ""}</text>`);
  }
  add(`<line class="ground" x1="${x(0)}" y1="${z(0)}" x2="${x(PITCH_M * 100)}" y2="${z(0)}"/>`);
  add(`<text class="axis" x="${padL - 8}" y="${z(0) - 4}" text-anchor="end">0</text>`);
  add(`<text class="axis" x="${padL - 8}" y="${z(200) + 4}" text-anchor="end">2 m</text>`);
  add(`<line class="tick" x1="${padL - 4}" y1="${z(200)}" x2="${padL}" y2="${z(200)}"/>`);

  // trajectory, sampled
  const seen = [], unseen = [], after = [];
  for (let s = 0; s <= d.tb + 0.4; s += 0.004) {
    const p = posAt(d, s);
    if (p[0] < 60) break;
    (s <= flightSeen ? seen : s <= d.tb ? unseen : after).push(p);
  }
  const line = (pts, fx, fy) => pts.map((p, i) => `${i ? "L" : "M"}${fx(p).toFixed(1)},${fy(p).toFixed(1)}`).join("");
  const top = (p) => y(p[1]), side = (p) => z(p[2]), px = (p) => x(p[0]);
  if (unseen.length) unseen.unshift(seen[seen.length - 1]);
  if (after.length) after.unshift(unseen.length ? unseen[unseen.length - 1] : seen[seen.length - 1]);
  for (const [pts, cls] of [[after, "after"], [unseen, "unseen"], [seen, "seen"]]) {
    if (pts.length < 2) continue;
    add(`<path class="traj ${cls}" d="${line(pts, px, top)}"/>`);
    add(`<path class="traj ${cls}" d="${line(pts, px, side)}"/>`);
  }
  // where the screen went dark
  const cut = posAt(d, flightSeen);
  add(`<line class="cut" x1="${x(cut[0])}" y1="${topY}" x2="${x(cut[0])}" y2="${sideY0 + sideH}"/>`);
  add(`<text class="cutl" x="${x(cut[0]) + 6}" y="${sideY0 - 12}">screen cut</text>`);
  // release + bounce markers
  add(`<circle class="rel" cx="${x(d.P0[0])}" cy="${y(d.P0[1])}" r="5"/>`);
  add(`<circle class="rel" cx="${x(d.P0[0])}" cy="${z(d.P0[2])}" r="5"/>`);
  add(`<circle class="bounce ${d.call}" cx="${x(d.bounce[0])}" cy="${y(d.bounce[1])}" r="9"/>`);
  add(`<circle class="bounce ${d.call}" cx="${x(d.bounce[0])}" cy="${z(0)}" r="7"/>`);
  add(`<text class="bl" x="${x(d.bounce[0])}" y="${y(d.bounce[1]) + (d.bounce[1] > 0 ? -16 : 26)}">${(d.bounce[0] / 100).toFixed(1)} m</text>`);

  const H = sideY0 + sideH + 36;
  return `<svg class="pitchmap ${opts.small ? "small" : ""}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Where the ball pitched">${parts.join("")}</svg>`;
}

/** Compact strip with every ball of the over (for the summary). */
export function overStripSVG(balls) {
  const W = 1000, H = 190, padL = 20, padR = 20, mapW = W - padL - padR;
  const x = (cm) => padL + (cm / 100 / PITCH_M) * mapW;
  const y = (cm) => (H - 30) / 2 + (cm / 100 / (HALF_W * 1.2)) * ((H - 30) / 2 - 8);
  const zf = CONFIG.zones.fullMax * 100, zg = CONFIG.zones.goodMax * 100;
  const out = [];
  for (const [a, b, cls] of [[0, zf, "full"], [zf, zg, "good"], [zg, PITCH_M * 100, "short"]]) {
    out.push(`<rect class="zone ${cls}" x="${x(a)}" y="4" width="${x(b) - x(a)}" height="${H - 38}"/>`);
  }
  out.push(`<rect class="pitch" x="${x(0)}" y="${y(-152)}" width="${mapW}" height="${y(152) - y(-152)}"/>`);
  for (const sx of [0, PITCH_M * 100]) out.push(`<rect class="stumps" x="${x(sx) - 2}" y="${y(-11.4)}" width="4" height="${y(11.4) - y(-11.4)}"/>`);
  for (const [a, b, cls, label] of [[0, zf, "full", "FULL"], [zf, zg, "good", "GOOD"], [zg, 1400, "short", "SHORT"]]) {
    out.push(`<text class="zlabel ${cls}" x="${(x(a) + x(b)) / 2}" y="${H - 14}">${label}</text>`);
  }
  // one lane per ball so balls that pitch close together never hide each other
  const lane = (i) => y(-120 + (240 * (i + 0.5)) / balls.length);
  balls.forEach((b, i) => {
    const cx = x(b.d.bounce[0]), cy = lane(i);
    out.push(`<circle class="dot ${b.correct ? "ok" : "miss"}" cx="${cx}" cy="${cy}" r="11"/>`);
    out.push(`<text class="dotl" x="${cx}" y="${cy + 4}">${i + 1}</text>`);
  });
  return `<svg class="overstrip" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Where each ball pitched">${out.join("")}</svg>`;
}

// ---------------------------------------------------------------- simple, TV-style pitch map
// The pitch drawn in perspective like a broadcast pitch map: batter's end at the
// bottom, bowler's end at the top, three coloured zones, a ball mark where it pitched.

function solveH(src, dst) {
  // homography mapping 4 src points to 4 dst points (8x8 Gaussian elimination)
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return ([x, y]) => {
    const w = h[6] * x + h[7] * y + 1;
    return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
  };
}

const PW = 600, PH = 660;
// metres: X along the pitch from the batter's stumps, Y across (+ = off side, drawn right)
const toScreen = solveH(
  [[0, -HALF_W], [0, HALF_W], [PITCH_M, -HALF_W], [PITCH_M, HALF_W]],
  [[80, 590], [520, 590], [238, 70], [362, 70]],
);
const poly = (pts) => pts.map((p) => toScreen(p).map((v) => v.toFixed(1)).join(",")).join(" ");
const ZONE_RGB = { full: "76,194,216", good: "127,216,146", short: "241,180,77" };

function pitchBase({ actual = null, chosen = null } = {}) {
  const zf = CONFIG.zones.fullMax, zg = CONFIG.zones.goodMax, zs = 13.5;
  const out = [];
  out.push(`<rect x="0" y="0" width="${PW}" height="${PH}" fill="#3d6f35"/>`);
  out.push(`<polygon points="${poly([[-0.6, -HALF_W - 0.25], [-0.6, HALF_W + 0.25], [PITCH_M + 0.6, HALF_W + 0.25], [PITCH_M + 0.6, -HALF_W - 0.25]])}" fill="#d9c79a"/>`);
  const zones = [["full", 0.0, zf, "FULL"], ["good", zf, zg, "GOOD"], ["short", zg, zs, "SHORT"]];
  for (const [k, a, b2, label] of zones) {
    const strong = actual === k, mine = chosen === k && chosen !== actual;
    const alpha = actual ? (strong ? 0.78 : 0.28) : 0.55;
    out.push(`<polygon points="${poly([[a, -HALF_W], [a, HALF_W], [b2, HALF_W], [b2, -HALF_W]])}" fill="rgba(${ZONE_RGB[k]},${alpha})"/>`);
    if (mine) out.push(`<polygon points="${poly([[a, -HALF_W], [a, HALF_W], [b2, HALF_W], [b2, -HALF_W]])}" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="10 8"/>`);
    // label on the leg side of the band, where balls never pitch; sized to fit the band
    const [lx, ly] = toScreen([(a + b2) / 2, -HALF_W * 0.6]);
    const bandH = toScreen([a, 0])[1] - toScreen([b2, 0])[1];
    const size = Math.max(15, Math.min(40, bandH * 0.62));
    out.push(`<text x="${lx}" y="${ly + size * 0.36}" class="pz-label" font-size="${size.toFixed(0)}" ${strong ? 'font-weight="900"' : ""}>${label}</text>`);
    if (mine) {
      const [mx, my] = toScreen([(a + b2) / 2, HALF_W + 0.55]);
      out.push(`<text x="${mx + 6}" y="${my + 12}" font-size="34">👆</text>`);
    }
  }
  // creases and stumps at both ends
  for (const x of [1.22, PITCH_M - 1.22]) out.push(`<polyline points="${poly([[x, -1.83], [x, 1.83]])}" class="pz-line"/>`);
  for (const x of [0, PITCH_M]) out.push(`<polyline points="${poly([[x, -1.32], [x, 1.32]])}" class="pz-line"/>`);
  for (const [x, hgt] of [[0, 34], [PITCH_M, 12]]) {
    for (const y of [-0.114, 0, 0.114]) {
      const [sx, sy] = toScreen([x, y]);
      out.push(`<line x1="${sx}" y1="${sy}" x2="${sx}" y2="${sy - hgt}" class="pz-stump" stroke-width="${x ? 2.5 : 5}"/>`);
    }
  }
  const [bx, by] = toScreen([0, 0]);
  out.push(`<text x="${bx}" y="${by + 52}" font-size="40" text-anchor="middle">🏏</text>`);
  return out;
}

const DEFS = "";

/** One ball: zones, the ball's track from the hand, a ball mark where it pitched. */
export function pitchViewSVG(d, answer) {
  const out = [DEFS, ...pitchBase({ actual: d.call, chosen: answer })];
  const track = [];
  for (let s = 0; s <= d.tb; s += d.tb / 30) { const p = posAt(d, s); track.push([p[0] / 100, p[1] / 100]); }
  out.push(`<polyline points="${poly(track)}" class="pz-track"/>`);
  const [x, y] = toScreen([d.bounce[0] / 100, d.bounce[1] / 100]);
  out.push(`<ellipse cx="${x}" cy="${y + 3}" rx="22" ry="8" fill="rgba(0,0,0,.35)"/>`);
  out.push(`<circle cx="${x}" cy="${y}" r="15" fill="#c62828" stroke="#fff" stroke-width="4"/>`);
  out.push(`<text x="${x + 24}" y="${y + 8}" class="pz-m">${(d.bounce[0] / 100).toFixed(1)} m</text>`);
  return `<svg class="pitchview" viewBox="0 0 ${PW} ${PH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Where the ball pitched">${out.join("")}</svg>`;
}

/** Whole set: every ball's mark, numbered, green if read right, red if not. */
export function overPitchSVG(balls) {
  const out = [DEFS, ...pitchBase()];
  balls.forEach((b, i) => {
    // keep dots on the off side, clear of the zone names, in three lanes
    const [x, y] = toScreen([b.d.bounce[0] / 100, 0.05 + (i % 3) * 0.48]);
    out.push(`<circle cx="${x}" cy="${y}" r="17" fill="${b.correct ? "#2e9d57" : "#d84a3a"}" stroke="#fff" stroke-width="3"/>`);
    out.push(`<text x="${x}" y="${y + 7}" class="pz-num">${i + 1}</text>`);
  });
  return `<svg class="pitchview" viewBox="0 0 ${PW} ${PH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Where each ball pitched">${out.join("")}</svg>`;
}

/** Tiny pitch with one zone lit, for the answer buttons. */
export function zoneIconSVG(call) {
  const out = [];
  out.push(`<polygon points="${poly([[0, -HALF_W], [0, HALF_W], [PITCH_M, HALF_W], [PITCH_M, -HALF_W]])}" fill="#d9c79a"/>`);
  const zf = CONFIG.zones.fullMax, zg = CONFIG.zones.goodMax;
  const r = { full: [0, zf], good: [zf, zg], short: [zg, 13.5] }[call];
  out.push(`<polygon points="${poly([[r[0], -HALF_W], [r[0], HALF_W], [r[1], HALF_W], [r[1], -HALF_W]])}" fill="rgb(${ZONE_RGB[call]})"/>`);
  return `<svg class="zone-icon" viewBox="60 50 480 560" aria-hidden="true">${out.join("")}</svg>`;
}
