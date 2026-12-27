// Pure game rules (no screen code), so they can be unit-tested.

export const RIGHT_SHOT = { full: "drive", good: "defend", short: "pull" };
export const DAY_MS = 86400000;

/** Super Over: runs for one ball. so = CONFIG.superOver; tookMs = time to pick after the cut. */
export function shotOutcome(so, call, shot, tookMs) {
  const base = shot ? so.outcomes[call][shot] : 0;
  const bonus = shot === RIGHT_SHOT[call] && tookMs <= so.quickBonus.seconds * 1000 ? so.quickBonus.runs : 0;
  return { base, bonus, res: base === "W" ? "W" : base + bonus };
}

/** Super Over stars: ★ win, ★★ no wicket lost, ★★★ no wicket and 2+ balls to spare. */
export function superOverStars(won, wickets, ballsLeft) {
  if (!won) return 0;
  if (wickets === 0 && ballsLeft >= 2) return 3;
  return wickets === 0 ? 2 : 1;
}

/** Training test stars: pass mark = ★, perfect = ★★, perfect and quick = ★★★. */
export function testStars(correct, total, avgSeconds, passScore, quickSeconds) {
  if (correct < passScore) return 0;
  if (correct < total) return 1;
  return avgSeconds <= quickSeconds ? 3 : 2;
}

/** Local calendar day as YYYY-MM-DD. */
export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Bowler of the Day number: launch day is #1. */
export function dayNumber(key, launch) {
  return Math.round((Date.parse(key) - Date.parse(launch)) / DAY_MS) + 1;
}

/** Consecutive days played, ending today (or yesterday if today isn't played yet). */
export function dailyStreak(results, today) {
  let n = 0;
  let t = Date.parse(today);
  if (!results[today]) t -= DAY_MS;
  for (;;) {
    const d = new Date(t);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    if (!results[key]) return n;
    n++; t -= DAY_MS;
  }
}

/** The day's six lengths: two of each, shuffled by the day's seeded random numbers. */
export function dailyCalls(rng) {
  const calls = ["full", "full", "good", "good", "short", "short"];
  for (let i = calls.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [calls[i], calls[j]] = [calls[j], calls[i]]; }
  return calls;
}
