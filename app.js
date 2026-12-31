import { CONFIG } from "./config.js";
import { makeCamera, makeDelivery, solve, sibling, drawBall, drawTrail, ballOnCanvas, seededRandom, setBallColour, BALL_COLOURS } from "./ball.js";
import { pitchMapSVG, pitchViewSVG, overPitchSVG, zoneIconSVG } from "./pitchmap.js";
import { play, unlockAudio, setSound, say, setCommentary } from "./sounds.js";
import { installKind, installHTML } from "./install.js";
import { themeFor, nextMode, THEME_ICON, THEME_NAME } from "./theme.js";
import { shotOutcome, RIGHT_SHOT, superOverStars, testStars, dateKey, dayNumber as dayNo, dailyStreak as streakOf, dailyCalls } from "./game.js";

const $ = (s) => document.querySelector(s);
const video = $("#video");
const canvas = $("#ball");
const ctx = canvas.getContext("2d");
const stage = $("#stage");
const DPR = () => Math.min(window.devicePixelRatio || 1, 3);

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("bi." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("bi." + k, JSON.stringify(v)); } catch {} },
};

const LABEL = { full: "Full", good: "Good length", short: "Short" };
const RANGE = { short: "8 m or more", good: "6 – 8 m", full: "under 6 m" };
const RGB = { full: "76,194,216", good: "127,216,146", short: "241,180,77" };
const ORDER = ["short", "good", "full"];
const LEVELS = CONFIG.chapters[0].levels;

const S = {
  cam: null,
  session: null,     // { kind, level, title, calls, speed, trail, freeze }
  balls: [],         // [{ d, flight, answer, correct, answerMs, snap, lastFrame }]
  idx: 0,
  mode: "live",      // "live" | "replay" | "lesson"
  cutFrame: 0,
  startT: 0,
  pendingMode: null,
  loop: 0,
  lastFrame: 0,
  cutAt: 0,
  view: { scale: 1, ox: 0, oy: 0 },
  lessonBalls: [],
  level: null,       // level currently open
};

// ------------------------------------------------------------------ progress
const progress = () => store.get("progress", {});
const lv = (id) => progress()[id] ?? {};
function saveLv(id, patch) { const p = progress(); p[id] = { ...(p[id] ?? {}), ...patch }; store.set("progress", p); }
const passed = (id) => (lv(id).stars ?? 0) >= 1;
const unlocked = (k) => k === 0 || passed(LEVELS[k - 1].id);
const starStr = (n) => "★".repeat(n) + "☆".repeat(3 - n);
const starsFor = (correct, total, avgS) => testStars(correct, total, avgS, CONFIG.passScore, CONFIG.quickAnswerS);

// ------------------------------------------------------------------ screens
function show(id) {
  document.querySelectorAll(".screen").forEach((el) => el.classList.toggle("active", el.id === id));
}
function overlay(id, on) { $(id).classList.toggle("show", on); }

// ------------------------------------------------------------------ menu colours (auto / day / night)
const phoneDark = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const saved = store.get("theme", "auto");
  const mode = THEME_ICON[saved] ? saved : "auto";
  const theme = themeFor(mode, phoneDark.matches);
  document.documentElement.classList.toggle("day", theme === "day");
  document.documentElement.classList.toggle("night", theme === "night");
  document.querySelector('meta[name="theme-color"]').setAttribute("content", theme === "day" ? "#f4f0e6" : "#0f2e20");
  const b = $("#theme-btn");
  b.innerHTML = THEME_ICON[mode];
  b.dataset.mode = mode;
  b.title = THEME_NAME[mode];
  b.setAttribute("aria-label", THEME_NAME[mode]);
}
phoneDark.addEventListener("change", applyTheme);
$("#theme-btn").addEventListener("click", () => { store.set("theme", nextMode(store.get("theme", "auto"))); applyTheme(); });

// ------------------------------------------------------------------ full-screen install guide
let installPrompt = null;                           // Chrome's install prompt, kept for our own button
const isNativeApp = () => !!window.Capacitor?.isNativePlatform?.();   // the App Store / TestFlight build
const isStandalone = () => isNativeApp() || navigator.standalone === true || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
const hintKey = (kind) => (kind === "appstore" ? "storeHint" : "installHint");   // ✕ on the App Store button is remembered apart
function renderInstall() {
  const offer = installKind({ ua: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, native: isNativeApp(),
    standalone: isStandalone(), canPrompt: !!installPrompt });
  const kind = store.get(hintKey(offer), "on") === "off" ? null : offer;
  for (const el of document.querySelectorAll(".install")) {
    el.innerHTML = kind ? installHTML(kind) : "";
    el.classList.toggle("hidden", !kind);
  }
}
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; renderInstall(); });
window.addEventListener("appinstalled", () => { installPrompt = null; store.set("installHint", "off"); renderInstall(); });
document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-install-x]")) {
    store.set(hintKey(e.target.closest(".install").querySelector("[data-store]") ? "appstore" : null), "off");
    renderInstall(); return;
  }
  if (e.target.closest("[data-install]") && installPrompt) {
    const p = installPrompt;
    installPrompt = null;                           // a prompt can only be used once
    p.prompt();
    if ((await p.userChoice.catch(() => null))?.outcome === "accepted") store.set("installHint", "off");
    renderInstall();
  }
});

// ------------------------------------------------------------------ updates
// A new version downloads in the background (sw.js). Show it as soon as it is ready instead of on the
// next launch: reload at once on the loading/home screen, otherwise the next time the player comes home.
let updatePending = false;
const onSafeScreen = () => ["loading", "home"].some((id) => $(`#${id}`).classList.contains("active"));
function applyUpdateIfSafe() { if (updatePending && onSafeScreen()) { updatePending = false; location.reload(); } }
function watchForUpdates() {
  const hadVersion = !!navigator.serviceWorker.controller;          // first install is not an update
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadVersion) { updatePending = true; applyUpdateIfSafe(); } });
  document.addEventListener("visibilitychange", () => {             // home-screen apps resume for days without relaunching
    if (document.visibilityState === "visible") navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
  });
}

// ------------------------------------------------------------------ boot
async function boot() {
  setCommentary(CONFIG.commentary);
  applyTheme();
  renderInstall();
  if (isNativeApp()) document.querySelectorAll(".web-only").forEach((el) => el.remove());   // no App Store link inside the app
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    watchForUpdates();
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  try {
    await loadLook(currentLook(), (f) => { $("#load-fill").style.width = `${Math.round(f * 100)}%`; });
  } catch (e) {
    $("#load-text").textContent = "Couldn’t load the bowler. Check your connection and reload.";
    console.error("load failed:", e?.message ?? String(e), video.error ? `video error ${video.error.code}` : "");
    return;
  }
  goHome();
}

// ---------------------------------------------------------------- match looks
const currentLook = () => {
  const id = store.get("look", "test");
  return CONFIG.looks.find((l) => l.id === id && l.ready) ?? CONFIG.looks[0];
};
const loadedVideo = { src: null };
async function loadLook(look, onProgress = () => {}) {
  S.cam = makeCamera(await (await fetch(look.camera)).json());
  setBallColour(look.ball);
  const big = Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1) >= 1500;
  const url = big ? look.media.hi : look.media.lo;
  if (loadedVideo.src !== url) {
    const blob = await fetchWithProgress(url, onProgress);
    if (video.src) URL.revokeObjectURL(video.src);
    video.poster = look.media.poster;
    video.src = URL.createObjectURL(blob);
    loadedVideo.src = url;
    // Safari / iPhone may not load a hidden video until it plays: wait briefly only.
    await new Promise((ok, bad) => {
      const t = setTimeout(ok, 1500);
      video.addEventListener("loadedmetadata", () => { clearTimeout(t); ok(); }, { once: true });
      video.addEventListener("error", () => { clearTimeout(t); bad(new Error("video")); }, { once: true });
      video.load();
    });
  }
  renderLookButton();
}
function renderLookButton() {
  const l = currentLook();
  $("#look-name").textContent = l.name;
  $("#look-swatch").style.background = l.kit;
}
const ballCss = (c) => `rgb(${(BALL_COLOURS[c] ?? BALL_COLOURS.red)[1]})`;
function openLooks() {
  const cur = currentLook().id;
  $("#look-cards").innerHTML = CONFIG.looks.map((l) => `
    <button class="tile look-card ${l.id === cur ? "on" : ""} ${l.ready ? "" : "locked"}" data-look="${l.id}" ${l.ready ? "" : "disabled"}>
      <div class="look-art"><span class="look-screen" style="background:${l.screen}"></span><span class="look-kit" style="background:${l.kit}"></span><span class="look-ball" style="background:${ballCss(l.ball)}"></span></div>
      <div class="ln">${l.name}</div>
      <div class="lb">${l.ball} ball · ${l.screen === "#141414" ? "black" : "white"} sightscreen</div>
      <div class="lb">${l.ready ? (l.id === cur ? "✓ selected" : "") : "coming soon"}</div>
    </button>`).join("");
  $("#look-loading").textContent = "";
  show("looks");
}
$("#look-btn").addEventListener("click", openLooks);
$("#looks-back").addEventListener("click", goHome);
$("#look-cards").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-look]");
  if (!b || b.disabled) return;
  store.set("look", b.dataset.look);
  $("#look-loading").textContent = "Loading…";
  try {
    await loadLook(currentLook(), (f) => { $("#look-loading").textContent = `Loading… ${Math.round(f * 100)}%`; });
    goHome();
  } catch { $("#look-loading").textContent = "Couldn’t load that look. Check your connection."; }
});

async function fetchWithProgress(url, onProgress) {
  const res = await fetch(url);
  // The iPhone app's file server answers video without an HTTP status (0); the data is all there.
  const ok = res.ok || (res.status === 0 && !/^https?:$/.test(location.protocol));
  if (!ok) throw new Error(`${url}: ${res.status}`);
  const total = +res.headers.get("content-length") || 0;
  if (!res.body || !total) { onProgress(1); return res.blob(); }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onProgress(got / total);
  }
  return new Blob(chunks, { type: "video/mp4" });
}

// ------------------------------------------------------------------ home
function goHome() { stopLoop(); video.pause(); renderHome(); renderPlay(); show("home"); applyUpdateIfSafe(); }

function renderHome() {
  const p = progress();
  let nextMarked = false;
  $("#tiles").innerHTML = LEVELS.map((l, k) => {
    const open = unlocked(k);
    const st = p[l.id]?.stars ?? 0;
    const isNext = open && st === 0 && !nextMarked;
    if (isNext) nextMarked = true;
    return `<button class="tile ${open ? "" : "locked"} ${isNext ? "next" : ""}" data-k="${k}" ${open ? "" : "disabled"}>
      <div class="t-top"><span class="num">${k + 1}</span><span class="stars">${open ? starStr(st) : "🔒"}</span></div>
      <div class="ln">${l.name}</div>
      <div class="lb">${Math.round(l.flight * 1000)} ms of flight${l.calls.length === 2 ? " · 2 lengths" : ""}</div>
    </button>`;
  }).join("");
  const done = LEVELS.filter((l) => passed(l.id)).length;
  const stars = LEVELS.reduce((s, l) => s + (p[l.id]?.stars ?? 0), 0);
  $("#ch-progress").textContent = `${done}/${LEVELS.length} levels · ${stars}/${LEVELS.length * 3} ★`;
  const any = done > 0;
  $("#warmup").disabled = !any;
  $("#warmup").classList.toggle("locked", !any);
  $("#warmup-lb").textContent = any ? "6 balls from your levels, real speed." : "Unlocks after you pass a level.";
  $("#coming").innerHTML = CONFIG.comingNext.map((c) => `<div>${c}</div>`).join("");
}

$("#tiles").addEventListener("click", (e) => {
  const b = e.target.closest("[data-k]");
  if (b && !b.disabled) openLevel(+b.dataset.k);
});
$("#placement").addEventListener("click", startPlacement);
$("#warmup").addEventListener("click", () => { if (!$("#warmup").disabled) startWarmup(); });

// ------------------------------------------------------------------ level screen
function openLevel(k) {
  stopLoop(); video.pause();
  const l = LEVELS[k];
  S.level = k;
  const st = lv(l.id);
  $("#lv-kicker").textContent = `Chapter 1 · Length · Level ${k + 1}`;
  $("#lv-name").textContent = l.name;
  $("#lv-flight").textContent = `The screen cuts ${Math.round(l.flight * 1000)} ms after release` +
    (l.calls.length === 2 ? " · full or short only" : " · short, good or full");
  $("#lv-stars").textContent = starStr(st.stars ?? 0);
  $("#st-learn-lb").textContent = `${l.lesson.title} · 30 s, slowed down`;
  $("#st-learn-st").textContent = st.lesson ? "✓ watched" : "start here";
  $("#st-learn").classList.toggle("next", !st.lesson);
  $("#st-practice-st").textContent = st.practice != null ? `best ${st.practice}/6` : "";
  $("#st-practice").classList.toggle("next", !!st.lesson && st.practice == null && !st.stars);
  $("#st-test-st").textContent = st.test != null ? `${starStr(st.stars ?? 0)} best ${st.test}/6` : st.lesson ? "" : "watch Learn first";
  $("#st-test").disabled = !st.lesson;
  $("#st-test").classList.toggle("locked", !st.lesson);
  $("#st-test").classList.toggle("next", !!st.lesson && st.practice != null && !st.stars);
  show("level");
}
$("#level-back").addEventListener("click", goHome);
$("#st-learn").addEventListener("click", () => startLesson(S.level));
$("#st-practice").addEventListener("click", () => startPractice(S.level));
$("#st-test").addEventListener("click", () => { if (!$("#st-test").disabled) startTest(S.level); });

// ------------------------------------------------------------------ sessions
function balanced(calls, n) {
  return shuffle(Array.from({ length: n }, (_, i) => calls[i % calls.length]));
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function startPractice(k) {
  const l = LEVELS[k];
  begin({ kind: "practice", level: k, title: `Level ${k + 1} · ${l.name} · Practise`, calls: l.calls, ...CONFIG.practice },
    balanced(l.calls, CONFIG.ballsPerSet).map((c) => ({ d: makeDelivery(S.cam, c, l.bands), flight: l.flight })));
}
function startTest(k) {
  const l = LEVELS[k];
  begin({ kind: "test", level: k, title: `Level ${k + 1} · ${l.name} · Test`, calls: l.calls, speed: 1, trail: false, freeze: false },
    balanced(l.calls, CONFIG.ballsPerSet).map((c) => ({ d: makeDelivery(S.cam, c, l.bands), flight: l.flight })));
}
function startPlacement() {
  // two balls from each level, easiest first
  const balls = LEVELS.flatMap((l, k) => shuffle([...l.calls]).slice(0, 2).map((c) =>
    ({ d: makeDelivery(S.cam, c, l.bands), flight: l.flight, levelK: k })));
  begin({ kind: "placement", title: "Placement test", calls: ORDER, speed: 1, trail: false, freeze: false }, balls);
}
function startWarmup() {
  const pool = LEVELS.map((l, k) => ({ l, k, w: 4 - (lv(l.id).stars ?? 0) })).filter((x) => passed(x.l.id));
  const pick = () => { let r = Math.random() * pool.reduce((s, x) => s + x.w, 0); for (const x of pool) if ((r -= x.w) <= 0) return x; return pool[0]; };
  const balls = Array.from({ length: CONFIG.ballsPerSet }, () => {
    const { l } = pick();
    const c = l.calls[Math.floor(Math.random() * l.calls.length)];
    return { d: makeDelivery(S.cam, c, l.bands), flight: l.flight };
  });
  begin({ kind: "warmup", title: "Daily warm-up", calls: ORDER, speed: 1, trail: false, freeze: false }, balls);
}

function begin(session, balls) {
  goImmersive();
  S.session = session;
  S.balls = balls;
  S.idx = 0;
  $("#calls").innerHTML = ORDER.filter((c) => session.calls.includes(c)).map((c) =>
    `<button class="call ${c}" data-call="${c}">${zoneIconSVG(c)}<span>${c.toUpperCase()}</span><small>${RANGE[c]}</small></button>`).join("");
  readyBall();
}

function goImmersive() {
  const touch = matchMedia("(pointer: coarse)").matches;
  // Home Screen and iPhone-app copies are already full screen; asking again crashes the iPhone app.
  if (touch && !isStandalone() && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen({ navigationUI: "hide" })
      .then(() => screen.orientation?.lock?.("landscape")).catch(() => {});
  }
  if ("wakeLock" in navigator) navigator.wakeLock.request("screen").catch(() => {});
}

// ------------------------------------------------------------------ lesson (slow demo, labelled)
function startLesson(k) {
  goImmersive();
  const l = LEVELS[k];
  const base = { speedKmh: 133, line: 10, swing: -1000 };
  S.lessonBalls = Object.entries(l.lesson.show).map(([call, m]) =>
    solve(S.cam, { call, speedKmh: base.speedKmh, bounce: [m * 100, base.line, CONFIG.ballRadiusCm], swing: base.swing }));
  S.session = { kind: "lesson", level: k, speed: CONFIG.lessonSpeed, trail: true, freeze: true, flight: l.flight };
  S.balls = [{ flight: l.flight }];
  S.idx = 0;
  $("#demo-title").textContent = l.lesson.title;
  $("#demo-text").textContent = l.lesson.cue;
  overlay("#demo", false);
  faceBall("lesson");
}
$("#demo-again").addEventListener("click", () => { overlay("#demo", false); faceBall("lesson"); });
$("#demo-next").addEventListener("click", () => {
  const k = S.session.level;
  saveLv(LEVELS[k].id, { lesson: true });
  overlay("#demo", false);
  startPractice(k);
});

// ------------------------------------------------------------------ a ball
function readyBall() {
  show("play");
  layout();
  stage.classList.remove("cut");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  video.pause();
  video.currentTime = 0;
  S.pendingMode = null;
  const b = S.balls[S.idx];
  $("#ready-count").textContent = S.session.kind === "superover"
    ? `${S.so.spec.name} · chase ${S.so.target} off ${S.so.spec.balls} ball${S.so.spec.balls > 1 ? "s" : ""} · ${S.so.spec.wickets} wicket${S.so.spec.wickets > 1 ? "s" : ""}`
    : `${S.session.title} · Ball ${S.idx + 1} of ${S.balls.length}`;
  const ms = Math.round(b.flight * 1000);
  $("#ready-hint").textContent = S.session.kind === "superover"
    ? (S.session.freeze ? `The picture freezes ${ms} ms after release. Right shot, fast = a cleaner hit.`
                        : `The screen goes dark ${ms} ms after release. Right shot, fast = a cleaner hit.`)
    : S.session.freeze
    ? `The picture freezes ${ms} ms after release. Then call the length.`
    : `The screen goes dark ${ms} ms after release. Then call the length.`;
  ["#answer", "#demo", "#shots", "#outcome"].forEach((o) => overlay(o, false));
  overlay("#ready", true);
  $("#replay-tag").classList.remove("show");
}

$("#face").addEventListener("click", () => {
  const mode = S.pendingMode ?? "live";
  S.pendingMode = null;
  faceBall(mode);
});
/** Leave whatever is playing and go back to where it was started from. */
function leave() {
  stopTimer(); stopLoop(); video.pause();
  ["#ready", "#answer", "#demo", "#shots", "#outcome"].forEach((o) => overlay(o, false));
  const k = S.session?.kind;
  if (["practice", "test", "lesson"].includes(k) && S.session.level != null) openLevel(S.session.level);
  else if (k === "superover") openSoLevels();
  else goHome();
}
$("#quit").addEventListener("click", leave);
$("#reveal-back").addEventListener("click", leave);

/** The phone's Back button (Android app, MainActivity.java): one screen back, the same as the ← buttons.
 *  Returns false on the home screen, so Back there leaves the app as usual. */
window.biBack = () => {
  const on = document.querySelector(".screen.active")?.id;
  if (["play", "reveal", "summary", "game-result"].includes(on)) { leave(); return true; }
  if (["level", "looks", "so-levels"].includes(on)) { goHome(); return true; }
  return false;
};

async function faceBall(mode) {
  S.mode = mode;
  const b = S.balls[S.idx];
  S.cutFrame = Math.floor((S.cam.releaseTime + b.flight) * S.cam.fps + 1e-6);
  ["#ready", "#answer", "#demo", "#shots", "#outcome"].forEach((o) => overlay(o, false));
  stage.classList.remove("cut");
  const speed = mode === "replay" ? 0.25 : S.session.speed;
  const label = { 0.25: "¼× replay", 0.35: "slow motion", 0.5: "½ speed", 0.75: "¾ speed" }[speed] ?? "";
  $("#replay-tag").textContent = label;
  $("#replay-tag").classList.toggle("show", speed < 1);
  show("play");
  layout();
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  video.muted = speed < 1 || !store.get("sound", true);   // Sound: off silences the bowler video too
  video.playbackRate = speed;
  video.defaultPlaybackRate = speed;
  const start = mode === "live" ? 0 : Math.max(0, S.cam.releaseTime - (mode === "lesson" ? 1.2 : 0.75));
  // Seek and play in the same tap: Safari blocks play() that comes after an await.
  if (Math.abs(video.currentTime - start) > 0.001) video.currentTime = start;
  S.startT = start;
  startLoop();
  try {
    await video.play();
    video.playbackRate = speed;
  } catch (e) {
    console.warn(e);
    stopLoop();
    S.pendingMode = mode;
    $("#ready-count").textContent = "Tap to play";
    overlay("#ready", true);
  }
}

const hasRVFC = "requestVideoFrameCallback" in HTMLVideoElement.prototype;

function drawFrame(i) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const dpr = DPR();
  if (S.mode === "lesson") {
    drawWatchRing(i);
    for (const d of S.lessonBalls) drawTrail(ctx, S.cam, d, i, S.view, RGB[d.call], 2.5 * dpr);
    for (const d of S.lessonBalls) drawBall(ctx, S.cam, d, i, S.view);
    return;
  }
  const d = S.balls[S.idx].d;
  if (S.session.trail || S.mode === "replay") drawTrail(ctx, S.cam, d, i, S.view, "255,255,255", 2 * dpr);
  drawBall(ctx, S.cam, d, i, S.view);
}

/** "Watch here": a ring round the release point in the last second before release. */
function drawWatchRing(i) {
  const s = i / S.cam.fps - S.cam.releaseTime;
  if (s > 0.02 || s < -1.1) return;
  const p = ballOnCanvas(S.cam, S.lessonBalls[0], i, S.view);
  if (!p) return;
  const dpr = DPR();
  const pulse = 1 + 0.15 * Math.sin(i / 4);
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 2 * dpr;
  ctx.setLineDash([6 * dpr, 5 * dpr]);
  ctx.beginPath(); ctx.arc(p.x, p.y, 34 * dpr * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = `700 ${12 * dpr}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.textAlign = "center";
  ctx.fillText("WATCH THE HAND", p.x, p.y - 44 * dpr);
  ctx.restore();
}

function startLoop() {
  stopLoop();
  let synced = false;
  const next = () => (S.loop = hasRVFC ? video.requestVideoFrameCallback(step) : requestAnimationFrame(() => step(0, null)));
  const step = (_now, meta) => {
    if (video.ended) { onCut(); return; }
    const t = meta ? meta.mediaTime : video.currentTime;
    if (!synced) {                       // ignore any stale frame from before the seek landed
      if (t < S.startT - 0.03 || t > S.startT + 0.6) { next(); return; }
      synced = true;
    }
    const i = Math.round(t * S.cam.fps + 0.001);
    if (i > S.cutFrame) { onCut(); return; }
    drawFrame(i);
    S.lastFrame = i;
    next();
  };
  next();
}

function stopLoop() {
  if (!S.loop) return;
  if (hasRVFC) video.cancelVideoFrameCallback(S.loop); else cancelAnimationFrame(S.loop);
  S.loop = 0;
}

function onCut() {
  stopLoop();
  video.pause();
  $("#replay-tag").classList.remove("show");
  if (S.mode === "lesson") {
    drawFrame(S.lastFrame);
    labelLesson(S.lastFrame);
    overlay("#demo", true);
    return;
  }
  if (S.mode === "replay") {
    setTimeout(() => show("reveal"), 900);
    return;
  }
  const ball = S.balls[S.idx];
  ball.lastFrame = S.lastFrame;
  ball.snap = snapshot();
  if (S.session.kind === "superover") {
    if (S.session.freeze) { drawFrame(S.lastFrame); $("#shots").classList.add("freeze"); }
    else { stage.classList.add("cut"); $("#shots").classList.remove("freeze"); }
    showShots();
    return;
  }
  if (S.session.freeze) {
    drawFrame(S.lastFrame);
    $("#answer").classList.add("freeze");
  } else {
    stage.classList.add("cut");
    $("#answer").classList.remove("freeze");
  }
  overlay("#answer", true);
  S.cutAt = performance.now();
}

function snapshot() {
  const c = document.createElement("canvas");
  c.width = S.cam.width; c.height = S.cam.height;
  try { c.getContext("2d").drawImage(video, 0, 0, c.width, c.height); } catch {}
  return c;
}

function pill(c, text, x, y, color, dpr) {
  const w = c.measureText(text).width + 14 * dpr, h = 22 * dpr;
  c.fillStyle = "rgba(10,14,12,0.82)";
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y - h / 2, w, h, 6 * dpr); else c.rect(x, y - h / 2, w, h);
  c.fill();
  c.fillStyle = color;
  c.fillText(text, x + 7 * dpr, y + 1);
}

function labelLesson(i) {
  const dpr = DPR();
  ctx.font = `700 ${13 * dpr}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.textBaseline = "middle";
  for (const d of S.lessonBalls) {
    const p = ballOnCanvas(S.cam, d, i, S.view);
    if (p) pill(ctx, `${d.call.toUpperCase()} · ${(d.bounce[0] / 100).toFixed(1)} m`, p.x + p.r + 10 * dpr, p.y, CONFIG.colors[d.call], dpr);
  }
}

$("#answer").addEventListener("click", (e) => {
  const b = e.target.closest("[data-call]");
  if (b) answer(b.dataset.call);
});

function answer(call) {
  if (!$("#answer").classList.contains("show")) return;
  overlay("#answer", false);
  const ball = S.balls[S.idx];
  ball.answer = call;
  ball.correct = call === ball.d.call;
  ball.answerMs = performance.now() - S.cutAt;
  play(ball.correct ? "right" : "wrong");
  renderReveal(ball);
  show("reveal");
  requestAnimationFrame(() => drawCompare(ball));
}

// ------------------------------------------------------------------ result of one ball
const WORD = { full: "FULL", good: "GOOD", short: "SHORT" };

function renderReveal(ball) {
  const { d } = ball;
  $("#v-mark").className = `v-mark ${ball.correct ? "ok" : "miss"}`;
  $("#v-mark").textContent = ball.correct ? "✓" : "✕";
  $("#v-actual").className = `pill big ${d.call}`;
  $("#v-actual").textContent = WORD[d.call];
  $("#v-answer").className = `pill ${ball.answer}`;
  $("#v-answer").textContent = WORD[ball.answer];
  $("#v-ball").innerHTML = `${S.idx + 1} / ${S.balls.length}<br>${d.speedKmh.toFixed(0)} km/h`;
  S.details = false;
  showMap(ball);
  $("#next").textContent = S.idx + 1 < S.balls.length ? "Next ball ▶" : "Finish ▶";
}

function showMap(ball) {
  $("#map").innerHTML = S.details ? pitchMapSVG(ball.d, ball.flight) : pitchViewSVG(ball.d, ball.answer);
  $("#details").classList.toggle("on", S.details);
}
$("#details").addEventListener("click", () => { S.details = !S.details; showMap(S.balls[S.idx]); });

/** The moment the screen cut, zoomed: this ball and the other lengths from the same release. */
function drawCompare(ball) {
  const cv = $("#compare");
  const r = cv.getBoundingClientRect();
  const dpr = DPR();
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const c = cv.getContext("2d");
  const i = ball.lastFrame;
  const others = ORDER.filter((k) => k !== ball.d.call && S.session.calls.includes(k)).map((k) => sibling(S.cam, ball.d, k));
  const all = [ball.d, ...others];

  const unit = { scale: 1, ox: 0, oy: 0 };
  const pts = all.map((d) => ballOnCanvas(S.cam, d, i, unit)).filter(Boolean);
  const rel = ballOnCanvas(S.cam, ball.d, Math.round(S.cam.releaseTime * S.cam.fps), unit);
  if (rel) pts.push(rel);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const hSrc = Math.min(S.cam.height, Math.max(260, (Math.max(...ys) - Math.min(...ys)) * 1.7));
  const wSrc = hSrc * 16 / 9;
  const sx = Math.min(Math.max(cx - wSrc / 2, 0), S.cam.width - wSrc);
  const sy = Math.min(Math.max(cy - hSrc / 2, 0), S.cam.height - hSrc);
  const k = cv.width / wSrc;
  c.fillStyle = "#000"; c.fillRect(0, 0, cv.width, cv.height);
  if (ball.snap) c.drawImage(ball.snap, sx, sy, wSrc, hSrc, 0, 0, cv.width, cv.height);
  const view = { scale: k, ox: -sx * k, oy: -sy * k };

  for (const d of others) drawTrail(c, S.cam, d, i, view, RGB[d.call], 2 * dpr);
  drawTrail(c, S.cam, ball.d, i, view, "255,255,255", 2.5 * dpr);
  for (const d of others) drawBall(c, S.cam, d, i, view, { ghost: true });
  drawBall(c, S.cam, ball.d, i, view);

  c.font = `700 ${12 * dpr}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  c.textBaseline = "middle";
  for (const d of all) {
    const p = ballOnCanvas(S.cam, d, i, view);
    if (!p) continue;
    const mine = d === ball.d;
    pill(c, mine ? `● ${d.call.toUpperCase()}` : `${d.call.toUpperCase()}`,
      p.x + p.r + 8 * dpr, p.y, mine ? "#fff" : CONFIG.colors[d.call], dpr);
  }
}

$("#replay").addEventListener("click", () => faceBall("replay"));
$("#next").addEventListener("click", () => {
  if (S.idx + 1 < S.balls.length) { S.idx++; readyBall(); }
  else finishSet();
});

// ------------------------------------------------------------------ end of a set
function finishSet() {
  const sess = S.session;
  if (sess.kind === "daily") return finishDaily();
  const balls = S.balls;
  const correct = balls.filter((b) => b.correct).length;
  const avgS = avg(balls.map((b) => b.answerMs)) / 1000;
  const per = {};
  for (const c of ORDER.filter((c) => sess.calls.includes(c))) {
    const of = balls.filter((b) => b.d.call === c);
    per[c] = [of.filter((b) => b.correct).length, of.length];
  }
  const hist = store.get("history", []);
  hist.push({ date: Date.now(), title: sess.title, kind: sess.kind, correct, total: balls.length, per });
  store.set("history", hist.slice(-200));

  const actions = [];
  let passText = "", passCls = "";
  const l = sess.level != null ? LEVELS[sess.level] : null;

  if (sess.kind === "practice") {
    const st = lv(l.id);
    saveLv(l.id, { practice: Math.max(st.practice ?? 0, correct) });
    passText = correct >= CONFIG.passScore ? "Ready for the test." : "Practise again, or try the test when you feel ready.";
    passCls = correct >= CONFIG.passScore ? "ok" : "miss";
    actions.push({ label: "Practise again", go: () => startPractice(sess.level) });
    actions.push({ label: "Take the test", primary: true, go: () => startTest(sess.level) });
  } else if (sess.kind === "test") {
    const st = lv(l.id);
    const stars = starsFor(correct, balls.length, avgS);
    saveLv(l.id, { test: Math.max(st.test ?? 0, correct), stars: Math.max(st.stars ?? 0, stars) });
    const next = LEVELS[sess.level + 1];
    if (stars) {
      passText = `${starStr(stars)}  Level passed.` + (stars < 3 ? (stars === 1 ? " 6/6 for two stars." : ` Answer within ${CONFIG.quickAnswerS} s for three.`) : "");
      passCls = "ok";
      actions.push({ label: "Test again", go: () => startTest(sess.level) });
      actions.push(next ? { label: `Level ${sess.level + 2}: ${next.name}`, primary: true, go: () => openLevel(sess.level + 1) }
                        : { label: "Chapter complete", primary: true, go: goHome });
    } else {
      passText = `You need ${CONFIG.passScore} of ${balls.length} to pass.`;
      passCls = "miss";
      actions.push({ label: "Practise", go: () => startPractice(sess.level) });
      actions.push({ label: "Try the test again", primary: true, go: () => startTest(sess.level) });
    }
  } else if (sess.kind === "placement") {
    let reached = 0;
    for (let k = 0; k < LEVELS.length; k++) {
      const mine = balls.filter((b) => b.levelK === k);
      if (mine.every((b) => b.correct)) {
        reached = k + 1;
        if (!passed(LEVELS[k].id)) saveLv(LEVELS[k].id, { stars: 1, lesson: true, placed: true });
      } else break;
    }
    passText = reached === LEVELS.length ? "You placed through the whole chapter."
      : reached ? `You placed through level ${reached}. Start at level ${reached + 1}.` : "Start from level 1.";
    passCls = "ok";
    actions.push({ label: "Home", go: goHome });
    actions.push({ label: reached < LEVELS.length ? `Open level ${reached + 1}` : "Daily warm-up", primary: true,
      go: () => (reached < LEVELS.length ? openLevel(reached) : startWarmup()) });
  } else {
    actions.push({ label: "Home", go: goHome });
    actions.push({ label: "Another warm-up", primary: true, go: startWarmup });
  }
  if (sess.kind !== "placement" && sess.kind !== "warmup") actions.unshift({ label: "Level", go: () => openLevel(sess.level) });

  $("#s-score").textContent = correct;
  $(".score .of").textContent = `/ ${balls.length}`;
  $("#s-level").textContent = sess.title;
  $("#s-pass").className = `pass ${passCls}`;
  $("#s-pass").textContent = passText;
  $("#s-break").innerHTML = Object.entries(per).map(([c, [ok, n]]) =>
    `<span class="c-${c}">${LABEL[c]} <b>${ok}/${n}</b></span>`).join("") +
    `<span class="muted">Avg answer ${avgS.toFixed(1)} s</span>`;
  $("#s-note").textContent = confusionNote(balls);
  $("#s-strip").innerHTML = overPitchSVG(balls);
  $("#s-over").innerHTML = balls.map((b, i) =>
    `<span class="ob ${b.correct ? "ok" : "miss"}" title="Ball ${i + 1}">${b.correct ? "✓" : "✕"}</span>`).join("");
  $("#s-actions").innerHTML = "";
  for (const a of actions) {
    const b = document.createElement("button");
    b.className = `btn ${a.primary ? "primary" : "ghost"}`;
    b.textContent = a.label;
    b.onclick = a.go;
    $("#s-actions").append(b);
  }
  show("summary");
}

const avg = (a) => a.reduce((s, x) => s + x, 0) / Math.max(a.length, 1);

function confusionNote(balls) {
  const misses = balls.filter((b) => !b.correct);
  if (!misses.length) return "Every length read correctly.";
  const counts = {};
  for (const b of misses) {
    const k = `${b.d.call}>${b.answer}`;
    counts[k] = (counts[k] ?? 0) + 1;
  }
  const [k, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const [was, said] = k.split(">");
  const what = { full: "full", good: "good-length", short: "short" };
  return `Most common miss: ${n} ${what[was]} ball${n > 1 ? "s" : ""} called ${LABEL[said].toLowerCase()}.`;
}

// ------------------------------------------------------------------ layout + keys
function layout() {
  const r = stage.getBoundingClientRect();
  const dpr = DPR();
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  const W = S.cam?.width ?? 1920, H = S.cam?.height ?? 1080;
  const scale = Math.max(r.width / W, r.height / H);           // object-fit: cover
  S.view = { scale: scale * dpr, ox: ((r.width - W * scale) / 2) * dpr, oy: ((r.height - H * scale) / 2) * dpr };
}
addEventListener("resize", () => { if ($("#play").classList.contains("active")) layout(); });

addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "escape" && ($("#play").classList.contains("active") || $("#reveal").classList.contains("active"))) { leave(); return; }
  if ($("#shots").classList.contains("show")) {
    const m = { "1": "drive", arrowup: "drive", "2": "defend", arrowright: "defend", "3": "pull", arrowdown: "pull" };
    if (m[k]) { playShot(m[k]); e.preventDefault(); }
    return;
  }
  if ($("#outcome").classList.contains("show") && (k === " " || k === "enter")) { $("#oc-next").click(); e.preventDefault(); return; }
  if ($("#answer").classList.contains("show")) {
    const map = { s: "short", arrowup: "short", g: "good", arrowright: "good", f: "full", arrowdown: "full" };
    if (map[k] && S.session.calls.includes(map[k])) answer(map[k]);
  } else if (k === " " || k === "enter") {
    if ($("#ready").classList.contains("show")) $("#face").click();
    else if ($("#reveal").classList.contains("active")) $("#next").click();
    else if ($("#demo").classList.contains("show")) $("#demo-next").click();
    else if ($("#summary").classList.contains("active")) $("#s-actions .primary")?.click();
    e.preventDefault();
  }
});

// ================================================================== PLAY (for everyone)
const todayKey = () => dateKey();
const dayNumber = (key) => dayNo(key, CONFIG.daily.launch);
const dailyStreak = () => streakOf(store.get("daily", {}), todayKey());
const shareUrl = () => (/^https?:$/.test(location.protocol) ? location.origin + location.pathname : CONFIG.publicUrl);
const circles = (bools) => bools.map((ok) => `<span class="ob ${ok ? "ok" : "miss"}">${ok ? "✓" : "✕"}</span>`).join("");

// ---- tabs
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
function setTab(t) {
  store.set("tab", t);
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  $("#tab-play").classList.toggle("hidden", t !== "play");
  $("#tab-train").classList.toggle("hidden", t !== "train");
}

function renderPlay() {
  setTab(store.get("tab", "play"));
  const key = todayKey(), res = store.get("daily", {})[key];
  $("#daily-no").textContent = `#${dayNumber(key)}`;
  const streak = dailyStreak();
  $("#daily-streak").textContent = streak ? `🔥 ${streak}` : "";
  if (res) {
    $("#daily-sub").textContent = `Done today: ${res.correct}/6. New balls tomorrow.`;
    $("#daily-row").innerHTML = circles(res.answers);
    $("#daily-cta").textContent = "Share ▶";
  } else {
    $("#daily-sub").textContent = "6 balls · same for everyone · once a day";
    $("#daily-row").innerHTML = "";
    $("#daily-cta").textContent = "Play ▶";
  }
  const rec = store.get("superover", { played: 0, won: 0 });
  $("#super-record").textContent = rec.played ? `🏆 ${rec.won} won of ${rec.played}` : "";
  const st = store.get("soLevels", {});
  const reached = SO.levels.filter((l) => (st[l.id] ?? 0) >= 1).length;
  const nextLv = SO.levels[Math.min(reached, SO.levels.length - 1)];
  $("#super-level").textContent = reached >= SO.levels.length ? "All 5 levels won" : `Level ${nextLv.id} · ${nextLv.name}`;
}

// ---- Bowler of the Day
$("#daily").addEventListener("click", () => {
  const res = store.get("daily", {})[todayKey()];
  if (res) showDailyResult(res);
  else startDaily();
});

function startDaily() {
  const key = todayKey();
  const rng = seededRandom("bowler-of-the-day:" + key);
  const calls = dailyCalls(rng);
  begin({ kind: "daily", title: `Bowler of the Day #${dayNumber(key)}`, calls: ORDER, speed: 1, trail: false, freeze: false },
    calls.map((c) => ({ d: makeDelivery(S.cam, c, CONFIG.bands, rng), flight: CONFIG.daily.flight })));
}

function finishDaily() {
  const balls = S.balls;
  const res = {
    answers: balls.map((b) => !!b.correct),
    correct: balls.filter((b) => b.correct).length,
    avgMs: Math.round(avg(balls.map((b) => b.answerMs))),
  };
  const all = store.get("daily", {});
  all[todayKey()] = res;
  store.set("daily", all);
  play(res.correct >= 4 ? "win" : "lose");
  showDailyResult(res);
}

function showDailyResult(res) {
  const key = todayKey(), no = dayNumber(key);
  const date = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const streak = dailyStreak();
  $("#gr-kicker").textContent = `Bowler of the Day #${no} · ${date}`;
  $("#gr-big").textContent = `${res.correct} / 6`;
  $("#gr-big").className = `gr-big ${res.correct >= 5 ? "ok" : res.correct >= 3 ? "mid" : "miss"}`;
  $("#gr-row").innerHTML = circles(res.answers);
  $("#gr-sub").textContent = `${streak ? `🔥 ${streak}-day streak · ` : ""}New balls tomorrow`;
  S.shareText = `🏏 Bowler of the Day #${no}\n${res.answers.map((ok) => (ok ? "🟩" : "🟥")).join("")}  ${res.correct}/6\nCan you read the length before it pitches?\n${shareUrl()}`;
  $("#gr-again").textContent = "Train ▶";
  $("#gr-again").onclick = () => { setTab("train"); goHome(); };
  $("#gr-stars").textContent = "";
  $("#gr-best").textContent = "";
  $("#gr-home").textContent = "Home";
  $("#gr-home").onclick = goHome;
  show("game-result");
}

// ---- Super Over
$("#super").addEventListener("click", openSoLevels);
$("#so-back").addEventListener("click", goHome);

const SO = CONFIG.superOver;
const soStars = () => store.get("soLevels", {});
const soBest = () => store.get("soBest", {});
const soUnlocked = (id) => id === 1 || (soStars()[id - 1] ?? 0) >= 1;
const ruleText = (l) => l.freeze ? (l.trail ? "Picture stays · ball path shown" : "Picture stays") : `Screen goes dark at ${Math.round(l.flight * 1000)} ms`;
const levelSpec = (l) => ({ ...l, type: "level", key: `L${l.id}`, balls: 6, wickets: SO.wickets, title: `Level ${l.id} · ${l.name}` });
const challengeSpec = (c) => ({ ...c, type: "challenge", title: `Challenge · ${c.name}` });
const bestText = (key) => { const b = soBest()[key]; return b?.bestBalls ? `Best: chased in ${b.bestBalls} ball${b.bestBalls > 1 ? "s" : ""}` : b?.bestRuns != null ? `Best: ${b.bestRuns} runs` : ""; };

function openSoLevels() {
  stopLoop(); video.pause();
  const st = soStars();
  let nextMarked = false;
  $("#so-tiles").innerHTML = SO.levels.map((l) => {
    const open = soUnlocked(l.id), stars = st[l.id] ?? 0;
    const isNext = open && !stars && !nextMarked;
    if (isNext) nextMarked = true;
    return `<button class="tile ${open ? "" : "locked"} ${isNext ? "next" : ""}" data-so="${l.id}" ${open ? "" : "disabled"}>
      <div class="t-top"><span class="num">${l.id}</span><span class="stars">${open ? starStr(stars) : "🔒"}</span></div>
      <div class="ln">${l.name}</div>
      <div class="lb">${ruleText(l)}</div>
      <div class="lb">Chase ${l.target[0]}–${l.target[1]} · ${l.answerSeconds} s to pick</div>
      <div class="lb best">${bestText(`L${l.id}`)}</div>
    </button>`;
  }).join("");
  $("#so-challenges").innerHTML = SO.challenges.map((c) => `
    <button class="tile challenge" data-ch="${c.key}">
      <div class="t-top"><span class="num">⚡</span><span class="stars">${(soBest()[c.key]?.wins ?? 0) ? "🏆 " + soBest()[c.key].wins : ""}</span></div>
      <div class="ln">${c.name}</div>
      <div class="lb">${c.desc}</div>
      <div class="lb">${c.target} off ${c.balls} · ${c.wickets} wkt${c.wickets > 1 ? "s" : ""}</div>
      <div class="lb best">${bestText(c.key)}</div>
    </button>`).join("");
  show("so-levels");
}
$("#so-tiles").addEventListener("click", (e) => {
  const b = e.target.closest("[data-so]");
  if (b && !b.disabled) startSuperOver(+b.dataset.so);
});
$("#so-challenges").addEventListener("click", (e) => {
  const b = e.target.closest("[data-ch]");
  if (b) startSO(challengeSpec(SO.challenges.find((c) => c.key === b.dataset.ch)));
});

function startSuperOver(levelId = 1) {
  startSO(levelSpec(SO.levels.find((l) => l.id === levelId) ?? SO.levels[0]));
}

function startSO(spec) {
  const mix = spec.mix ?? SO.mix;
  const pick = () => { const r = Math.random(); return r < mix.full ? "full" : r < mix.full + mix.good ? "good" : "short"; };
  const target = Array.isArray(spec.target) ? spec.target[0] + Math.floor(Math.random() * (spec.target[1] - spec.target[0] + 1)) : spec.target;
  S.so = { spec, target, runs: 0, wkts: 0, log: [], over: false };
  begin({ kind: "superover", title: spec.title, calls: ORDER, speed: 1, trail: spec.trail, freeze: spec.freeze },
    Array.from({ length: spec.balls }, () => ({
      d: makeDelivery(S.cam, pick(), spec.bands ?? CONFIG.bands, Math.random, { speedKmh: spec.speedKmh, swingCm: spec.swingCm }),
      flight: spec.flight,
    })));
}

function boardText() {
  const so = S.so, left = so.spec.balls - so.log.length, need = Math.max(0, so.target - so.runs);
  const wl = so.spec.wickets - so.wkts;
  return `<b>${so.runs}/${so.wkts}</b> <span class="muted">·</span> need <b>${need}</b> off <b>${left}</b> <span class="muted">·</span> ${"🏏".repeat(Math.max(wl, 0))}`;
}

let timerRaf = 0, timerStart = 0;
function stopTimer() { cancelAnimationFrame(timerRaf); timerRaf = 0; }
function showShots() {
  $("#so-board").innerHTML = boardText();
  overlay("#shots", true);
  timerStart = performance.now();
  const total = S.so.spec.answerSeconds * 1000, quick = SO.quickRead.seconds * 1000;
  const fill = $("#timer-fill");
  const tick = () => {
    const el = performance.now() - timerStart, f = Math.min(1, el / total);
    fill.style.width = `${(1 - f) * 100}%`;
    fill.style.background = el < quick ? "#f3c969" : "";
    if (f >= 1) { stopTimer(); playShot(null); return; }
    timerRaf = requestAnimationFrame(tick);
  };
  stopTimer(); tick();
}

$("#shots").addEventListener("click", (e) => {
  const b = e.target.closest("[data-shot]");
  if (b) playShot(b.dataset.shot);
});

const OUT_WHY = { "full:pull": "Bowled! Too full to pull.", "full:drive": "Edged to the keeper.", "good:drive": "Edged and caught!",
  "good:pull": "Top edge, caught!", "short:drive": "Top edge, caught!", "short:defend": "Gloved to the keeper.", "short:pull": "Top edge, caught at fine leg." };
const SHOT_NAME = { drive: "DRIVE", defend: "DEFEND", pull: "PULL" };
// commentator lines (short, everyday cricket words); out lines follow how the ball got you out
const pickLine = (lines) => lines[Math.floor(Math.random() * lines.length)];
const CALL_LINES = {
  six: ["Six!", "That's huge! Six!", "Into the stands! Six!", "Maximum!", "Out of the ground! Six!"],
  four: ["Four!", "Cracking shot! Four!", "Races away for four!", "Beautiful timing, four!", "Finds the gap, four!"],
  lucky6: ["Six! Lucky one!", "Got away with that! Six!"],
  lucky4: ["Four, but lucky!", "Off the edge, and it runs away for four!"],
  bowled: ["Bowled him!", "Gone! Clean bowled!", "Timber!"],
  caught: ["Up in the air, and taken!", "Edged, and caught!", "Gone! Caught!"],
  gloved: ["Gloved behind! Gone!", "Caught behind!"],
  won: ["What a chase! Won it!", "Done it! What a finish!", "Brilliant batting, that's the win!"],
  lost: ["Just short.", "Not today. So close.", "Fell short of the target."],
};
function commentate(res, call, shot, lucky) {
  if (!CONFIG.commentary) return;
  if (res === "W") {
    const why = OUT_WHY[`${call}:${shot}`] ?? "";
    say(pickLine(/Bowled/.test(why) ? CALL_LINES.bowled : /Gloved/.test(why) ? CALL_LINES.gloved : CALL_LINES.caught), { delayMs: 350, pitch: 0.95 });
  } else if (res === 6) say(pickLine(lucky ? CALL_LINES.lucky6 : CALL_LINES.six), { delayMs: 250 });
  else if (res === 4) say(pickLine(lucky ? CALL_LINES.lucky4 : CALL_LINES.four), { delayMs: 250 });
}
function playShot(shot) {
  if (!$("#shots").classList.contains("show")) return;
  const took = performance.now() - timerStart;
  stopTimer();
  overlay("#shots", false);
  const so = S.so, call = S.balls[S.idx].d.call;
  const { res, right, quick, lucky } = shotOutcome(SO, call, shot, took);
  so.log.push(res);
  if (res === "W") so.wkts++; else so.runs += res;
  play(res === "W" ? "out" : res === 6 ? "six" : res === 4 ? "four" : res > 0 ? "runs" : "dot");
  if (quick) setTimeout(() => play("early"), 180);
  $("#oc-big").textContent = res === "W" ? "OUT!" : res === 6 ? "SIX!" : res === 4 ? "FOUR!" : res === 0 ? "Dot ball" : `${res} run${res > 1 ? "s" : ""}`;
  $("#oc-big").className = `oc-big ${res === "W" ? "miss" : res >= 4 ? "ok" : "mid"}`;
  celebrate(res === "W" ? "out" : res === 6 ? "six" : res === 4 ? "four" : null);
  commentate(res, call, shot, lucky);
  $("#oc-why").innerHTML = (quick ? `<div class="oc-early">⚡ Quick read: clean hit</div>` : "") +
    (lucky ? `<div class="oc-lucky">🍀 Lucky! Wrong shot</div>` : "") +
    (res === "W" ? `${OUT_WHY[`${call}:${shot}`] ?? "Out!"} ` : !shot ? "Too late! " : "") +
    `It was <span class="pill ${call}">${call.toUpperCase()}</span>` + (shot ? ` · you played <b>${SHOT_NAME[shot]}</b>` : "") +
    (!right ? ` · best: <b>${SHOT_NAME[RIGHT_SHOT[call]]}</b>` : "");
  const won = so.runs >= so.target, lost = so.wkts >= so.spec.wickets, last = so.log.length >= so.spec.balls;
  so.over = won || lost || last;
  $("#oc-board").innerHTML = so.over ? "" : boardText();
  $("#oc-next").textContent = so.over ? "See result ▶" : "Next ball ▶";
  overlay("#outcome", true);
}

$("#oc-next").addEventListener("click", () => {
  overlay("#outcome", false);
  if (S.so.over) return showSuperResult();
  S.idx++;
  // straight into the next ball: this tap lets Safari start the video
  show("play"); layout(); stage.classList.remove("cut");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  faceBall("live");
});

const chip = (r) => `<span class="chip ${r === "W" ? "w" : r >= 4 ? "b" : ""}">${r === "W" ? "W" : r === 0 ? "•" : r}</span>`;
function showSuperResult() {
  const so = S.so, spec = so.spec, won = so.runs >= so.target;
  play(won ? "win" : "lose");
  if (CONFIG.commentary) say(pickLine(won ? CALL_LINES.won : CALL_LINES.lost), { delayMs: 400 });
  buzz(won ? "win" : "lose");
  if (won) confetti();
  const used = so.log.length, left = spec.balls - used;
  const stars = superOverStars(won, so.wkts, left);
  const rec = store.get("superover", { played: 0, won: 0 });
  rec.played++; if (won) rec.won++;
  store.set("superover", rec);
  // personal bests
  const bests = soBest(), b = bests[spec.key] ?? { wins: 0 };
  let newBest = "";
  if (won) {
    b.wins = (b.wins ?? 0) + 1;
    if (!b.bestBalls || used < b.bestBalls) { if (b.bestBalls) newBest = `🎉 New best: chased in ${used} balls`; b.bestBalls = used; }
  } else if (b.bestRuns == null || so.runs > b.bestRuns) { b.bestRuns = so.runs; }
  bests[spec.key] = b; store.set("soBest", bests);

  let next = null;
  if (spec.type === "level") {
    const st = soStars(); st[spec.id] = Math.max(st[spec.id] ?? 0, stars); store.set("soLevels", st);
    next = SO.levels.find((l) => l.id === spec.id + 1);
  }
  $("#gr-kicker").textContent = `Super Over · ${spec.title}`;
  $("#gr-big").textContent = won ? "WON! 🏆" : "LOST";
  $("#gr-big").className = `gr-big ${won ? "ok" : "miss"}`;
  $("#gr-stars").textContent = won && spec.type === "level" ? starStr(stars) : "";
  $("#gr-row").innerHTML = so.log.map(chip).join("");
  $("#gr-sub").textContent = won
    ? `Chased ${so.target} in ${used} ball${used > 1 ? "s" : ""}` + (spec.type === "level" ? (next ? ` · ${next.name} unlocked` : " · You beat the top level!") : "")
    : `Made ${so.runs} of ${so.target}${so.wkts >= spec.wickets ? ", all out" : ""}`;
  $("#gr-best").textContent = newBest;
  const runs = so.log.map((r) => (r === "W" ? "W" : r === 0 ? "•" : r)).join(" ");
  S.shareText = won
    ? `🏏 Super Over (${spec.name}): chased ${so.target} in ${used} balls! 🏆\n${runs}\nRead the ball, pick your shot:\n${shareUrl()}`
    : `🏏 Super Over (${spec.name}): needed ${so.target}, made ${so.runs}\n${runs}\nCan you chase it?\n${shareUrl()}`;
  if (won && next) { $("#gr-again").textContent = `Next: ${next.name} ▶`; $("#gr-again").onclick = () => startSuperOver(next.id); }
  else { $("#gr-again").textContent = "Play again ▶"; $("#gr-again").onclick = () => startSO(spec); }
  $("#gr-home").textContent = "Levels";
  $("#gr-home").onclick = openSoLevels;
  show("game-result");
}

// ---- vibration: felt even when the phone is on silent. The iPhone app gets native haptics through a
// message handler (ios/App/App/CapacitorView.swift), the Android app through window.BIAndroid
// (android/…/MainActivity.java); Android browsers use navigator.vibrate; others: nothing.
const BUZZ = { six: [40, 60, 40, 60, 90], four: [40, 60, 60], out: [240], win: [60, 80, 60, 80, 140], lose: [160, 100, 160] };
function buzz(kind) {
  const ios = window.webkit?.messageHandlers?.haptic;
  if (ios) { try { ios.postMessage(kind); } catch {} return; }
  if (window.BIAndroid) { try { window.BIAndroid.buzz(kind); } catch {} return; }
  try { if (BUZZ[kind]) navigator.vibrate?.(BUZZ[kind]); } catch {}
}

// ---- celebrations (big and wordless: seen at arm's length on a phone)
const STUMPS_SVG = `<svg class="fx-stumps" viewBox="0 0 120 150" aria-hidden="true">
  <rect class="stump" x="27" y="34" width="11" height="112" rx="4"/><rect class="stump mid" x="54.5" y="34" width="11" height="112" rx="4"/>
  <rect class="stump" x="82" y="34" width="11" height="112" rx="4"/>
  <rect class="bail b1" x="30" y="25" width="30" height="7" rx="3.5"/><rect class="bail b2" x="60" y="25" width="30" height="7" rx="3.5"/></svg>`;
const BURST = { six: ["#f3c969", "#ffe08a", "#ffffff", "#f1b44d", "#7fd892"], four: ["#4cc2d8", "#a6e6f2", "#ffffff", "#7fd892"] };
function restartAnim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function celebrate(kind) {
  const fx = $("#fx");
  fx.innerHTML = "";
  $("#outcome .fx-stumps")?.remove();
  restartAnim($("#oc-big"), "pop");
  if (!kind) return;
  if (kind === "six" || kind === "four") {
    fx.insertAdjacentHTML("beforeend", `<div class="fx-glow ${kind}"></div><div class="fx-ball ${kind}"></div><div class="confetti"></div>`);
    confetti(fx.lastElementChild, BURST[kind], kind === "six" ? 70 : 34);
  } else if (kind === "out") {
    fx.insertAdjacentHTML("beforeend", `<div class="fx-out"></div>`);
    $("#outcome").insertAdjacentHTML("afterbegin", STUMPS_SVG);      // above the headline, not over it
    restartAnim($("#outcome"), "shake");
  }
  setTimeout(() => { if (fx.firstElementChild) fx.innerHTML = ""; }, 2400);
  buzz(kind);
}
function confetti(box = $("#confetti"), colors = ["#f3c969", "#7fd892", "#4cc2d8", "#ef6a5a", "#ffffff", "#f1b44d"], count = 80) {
  box.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const p = document.createElement("i");
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${Math.random() * 0.6}s`;
    p.style.animationDuration = `${1.8 + Math.random() * 1.4}s`;
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.append(p);
  }
  setTimeout(() => (box.innerHTML = ""), 3600);
}

// ---- sharing
function toast(msg) { const t = $("#gr-toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 1800); }
$("#gr-whatsapp").addEventListener("click", () => window.open(`https://wa.me/?text=${encodeURIComponent(S.shareText)}`, "_blank"));
$("#gr-share").addEventListener("click", async () => {
  try {
    if (window.BIAndroid) window.BIAndroid.share(S.shareText);          // Android app: the phone's share sheet
    else if (navigator.share) await navigator.share({ text: S.shareText });
    else { await navigator.clipboard.writeText(S.shareText); toast("Copied. Paste it anywhere."); }
  } catch {}
});


// ---- batter's helmet view (on by default)
function applyHelmet() {
  const on = store.get("helmet", true);
  stage.classList.toggle("no-helmet", !on);
  $("#helmet-toggle").textContent = `🪖 Helmet: ${on ? "on" : "off"}`;
}
$("#helmet-toggle").addEventListener("click", (e) => { e.stopPropagation(); store.set("helmet", !store.get("helmet", true)); applyHelmet(); });
applyHelmet();

// ---- sound (on by default); browsers need a tap before audio can start
function applySound() {
  const on = store.get("sound", true);
  setSound(on);
  $("#sound-toggle").textContent = `${on ? "🔊" : "🔇"} Sound: ${on ? "on" : "off"}`;
  if (!on) video.muted = true;
}
$("#sound-toggle").addEventListener("click", (e) => { e.stopPropagation(); unlockAudio(); store.set("sound", !store.get("sound", true)); applySound(); });
addEventListener("pointerdown", unlockAudio, { passive: true });
addEventListener("keydown", unlockAudio);
applySound();

boot();
