// Pure game rules (no screen code), so they can be unit-tested.

export const RIGHT_SHOT = { full: "drive", good: "defend", short: "pull" };
export const DAY_MS = 86400000;

/** Pick a value from [[value, weight], ...]; rng() returns [0, 1). */
export function pickWeighted(table, rng = Math.random) {
  const total = table.reduce((sum, [, w]) => sum + w, 0);
  let r = rng() * total;
  for (const [value, w] of table) { r -= w; if (r < 0) return value; }
  return table[table.length - 1][0];
}

/**
 * Super Over: what one ball produces. so = CONFIG.superOver; tookMs = time to pick after the cut.
 * The right shot usually scores and is safe; a wrong one is usually punished, sometimes lucky.
 * A quick right shot (within so.quickRead.seconds) is a cleaner hit: never out, never more than 6.
 * Returns { res: runs or "W", right, quick, lucky } (lucky = wrong shot that still went for 4 or 6).
 */
export function shotOutcome(so, call, shot, tookMs, rng = Math.random) {
  if (!shot) return { res: 0, right: false, quick: false, lucky: false };          // too late: the ball goes by
  const right = shot === RIGHT_SHOT[call];
  const quick = right && tookMs <= so.quickRead.seconds * 1000;
  const res = pickWeighted(quick ? so.quickRead.outcomes[call] : so.outcomes[call][shot], rng);
  return { res, right, quick, lucky: !right && res !== "W" && res >= 4 };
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
