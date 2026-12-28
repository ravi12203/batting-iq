// All tunable settings for the trainer live here.
// Distances are metres from the batter's stumps unless marked cm.
const DEFAULT_BANDS = { full: [2.6, 5.7], good: [6.3, 7.7], short: [8.3, 11.4] };
const CLOSE_BANDS = { full: [4.9, 5.8], good: [6.2, 7.8], short: [8.2, 9.2] };
const ALL = ["short", "good", "full"];

export const CONFIG = {
  publicUrl: "https://battingiq.intelworks.app/",
  commentary: false,   // spoken "Six!/Four!/Bowled!" lines (sounds.js say): off until decided   // shared links point here (the iPhone app has no web address)
  appName: "Batting Intelligence",
  ballsPerSet: 6,
  passScore: 5,                       // test: 5/6 = ★, 6/6 = ★★, 6/6 and quick answers = ★★★
  quickAnswerS: 1.2,                  // average answer time for the third star

  practice: { speed: 0.5, trail: true, freeze: true },   // help used in every Practise round
  lessonSpeed: 0.35,

  chapters: [
    {
      id: "length", name: "Length", blurb: "Short, good or full: where will it pitch?",
      levels: [
        { id: "L1", name: "Full or short?", flight: 0.18, calls: ["short", "full"],
          bands: { full: [2.6, 5.0], short: [9.0, 11.4] },
          lesson: { show: { full: 4.0, short: 10.0 },
            title: "Same hand, two lengths",
            cue: "A short ball leaves the hand angled down. By the cut it has already dropped to stump height. A full ball is still up against the sightscreen." } },
        { id: "L2", name: "Add good length", flight: 0.18, calls: ALL, bands: DEFAULT_BANDS,
          lesson: { show: { full: 4.5, good: 7.0, short: 10.0 },
            title: "Good length sits in between",
            cue: "At the cut, a good-length ball is around the bottom of the sightscreen: lower than a full ball, higher than a short one." } },
        { id: "L3", name: "Close calls", flight: 0.18, calls: ALL, bands: CLOSE_BANDS,
          lesson: { show: { full: 5.5, good: 6.5, short: 8.6 },
            title: "Near the edges, the gap is small",
            cue: "A full ball at 5.5 m and a good one at 6.5 m look almost the same. The difference is a ball’s height or two at the cut. Watch the ball, not the bowler." } },
        { id: "L4", name: "Earlier read", flight: 0.12, calls: ALL, bands: DEFAULT_BANDS,
          lesson: { show: { full: 4.5, good: 7.0, short: 10.0 },
            title: "Less flight, smaller gap",
            cue: "The screen now cuts at 0.12 s. Read the angle the ball comes out at: flatter for full, steeper for short." } },
        { id: "L5", name: "Earlier close calls", flight: 0.12, calls: ALL, bands: CLOSE_BANDS,
          lesson: { show: { full: 5.5, good: 6.5, short: 8.6 },
            title: "Early and close",
            cue: "Close lengths with only 0.12 s of flight. Trust the first angle out of the hand." } },
        { id: "L6", name: "Out of the hand", flight: 0.06, calls: ALL, bands: DEFAULT_BANDS,
          lesson: { show: { full: 4.5, good: 7.0, short: 10.0 },
            title: "It’s all in the release",
            cue: "Just 0.06 s after release, about two metres of flight. Lock your eyes on the hand and read the first movement of the ball." } },
      ],
    },
  ],
  // ---- Play (for everyone)
  daily: { launch: "2026-12-24", flight: 0.18 },
  superOver: {
    wickets: 2,
    // a cricket career ladder: win a level to unlock the next
    levels: [
      { id: 1, name: "Gully",         freeze: true,  trail: true,  flight: 0.18, target: [9, 11],  answerSeconds: 5 },
      { id: 2, name: "School",        freeze: true,  trail: false, flight: 0.18, target: [11, 13], answerSeconds: 4 },
      { id: 3, name: "Club",          freeze: false, trail: false, flight: 0.18, target: [12, 15], answerSeconds: 3 },
      { id: 4, name: "State",         freeze: false, trail: false, flight: 0.12, target: [14, 16], answerSeconds: 2.5 },
      { id: 5, name: "International", freeze: false, trail: false, flight: 0.06, target: [15, 18], answerSeconds: 2.2 },
    ],
    // right shot within 1 s of the cut = a cleaner hit: never out, more boundaries, but a fielder can still
    // stop it (so even a perfect read sometimes gives 1 or 2); never more than 6
    quickRead: { seconds: 1.0, outcomes: {
      full:  [[6, 35], [4, 45], [2, 15], [1, 5]],
      good:  [[1, 50], [2, 35], [4, 10], [0, 5]],
      short: [[6, 45], [4, 35], [2, 12], [1, 8]] } },
    mix: { full: 0.35, good: 0.35, short: 0.30 },
    // named challenges (fictional, no real teams): each tweaks the deliveries
    challenges: [
      { key: "dusk", name: "Dusk swing", desc: "Late sun, the ball swings big. Lots of full balls.",
        freeze: false, trail: false, flight: 0.18, answerSeconds: 3, target: 13, balls: 6, wickets: 2,
        mix: { full: 0.55, good: 0.3, short: 0.15 }, swingCm: [-1600, -1200] },
      { key: "bouncers", name: "Bouncer barrage", desc: "A fast bowler peppers you short. Pull or survive.",
        freeze: false, trail: false, flight: 0.18, answerSeconds: 2.5, target: 16, balls: 6, wickets: 2,
        mix: { full: 0.15, good: 0.25, short: 0.6 }, speedKmh: [135, 141] },
      { key: "yorkers", name: "Yorker test", desc: "Full and straight at the toes. Read it, drive it.",
        freeze: false, trail: false, flight: 0.18, answerSeconds: 2.5, target: 12, balls: 6, wickets: 2,
        mix: { full: 0.6, good: 0.25, short: 0.15 }, bands: { full: [2.0, 4.0], good: [6.3, 7.7], short: [8.3, 11.4] } },
      { key: "last2", name: "10 off 2", desc: "Two balls left, ten to win. No room for a defensive shot.",
        freeze: false, trail: false, flight: 0.18, answerSeconds: 2.5, target: 10, balls: 2, wickets: 1 },
      { key: "death", name: "Death over", desc: "18 to win, one wicket, the screen cuts at 120 ms.",
        freeze: false, trail: false, flight: 0.12, answerSeconds: 2.2, target: 18, balls: 6, wickets: 1 },
    ],
    // each shot against each length: [runs or "W" (out), chance %]. The right shot (full→drive, good→defend,
    // short→pull) usually scores and is safe; a wrong one is usually punished, sometimes lucky (cricket coaching:
    // pull = back foot, across the line, for short balls; pulling a pitched-up ball risks bowled/LBW).
    outcomes: {
      full:  { drive:  [[4, 50], [6, 15], [2, 15], [1, 10], [0, 5], ["W", 5]],
               defend: [[0, 55], [1, 45]],
               pull:   [["W", 55], [0, 30], [1, 10], [6, 5]] },
      good:  { drive:  [["W", 35], [0, 30], [1, 15], [2, 10], [4, 10]],
               defend: [[0, 35], [1, 50], [2, 15]],
               pull:   [["W", 30], [0, 40], [1, 15], [4, 15]] },
      short: { drive:  [["W", 40], [0, 35], [1, 10], [4, 15]],
               defend: [[0, 80], [1, 15], ["W", 5]],
               pull:   [[4, 45], [6, 35], [1, 10], ["W", 10]] },
    },
  },
  comingNext: ["Line · leave or play", "Swing · in, out or straight", "Pace · stock or slower", "Match · pick the shot"],

  speedKmh: [128, 138],         // release speed
  lineCm: [-10, 26],            // pitching line, cm from middle stump (+ = off side)
  swingCm: [-1300, -700],       // sideways acceleration (cm/s^2): negative = inswing to a right-hander
  dragCm: 640,                  // along-pitch deceleration (cm/s^2)
  ballRadiusCm: 3.6,
  shutter: 1 / 120,             // motion-blur exposure for the drawn ball

  // Length zones (where the ball pitches).
  zones: { fullMax: 6.0, goodMax: 8.0 },
  bands: DEFAULT_BANDS,

  colors: { full: "#4cc2d8", good: "#7fd892", short: "#f1b44d" },

  media: {
    hi: "media/delivery_1080p60.mp4",
    lo: "media/delivery_720p60.mp4",
    poster: "media/poster.jpg",
    camera: "data/camera.json",
  },

  // ---- Match looks: bowler's kit, ball colour and sightscreen (plain colours, no logos)
  looks: [
    { id: "test", name: "Test whites", kit: "#efeadc", ball: "red", screen: "#f2f2ee", ready: true,
      media: { hi: "media/delivery_1080p60.mp4", lo: "media/delivery_720p60.mp4", poster: "media/poster.jpg" }, camera: "data/camera.json" },
    { id: "daynight", name: "Day-night", kit: "#efeadc", ball: "pink", screen: "#f2f2ee", ready: true,
      media: { hi: "media/delivery_1080p60.mp4", lo: "media/delivery_720p60.mp4", poster: "media/poster.jpg" }, camera: "data/camera.json" },
    { id: "blue", name: "Blue", kit: "#1f4fbf", ball: "white", screen: "#141414", ready: true,
      media: { hi: "media/delivery_blue_1080p60.mp4", lo: "media/delivery_blue_720p60.mp4", poster: "media/poster_blue.jpg" }, camera: "data/camera_blue.json" },
    { id: "green", name: "Green", kit: "#11804a", ball: "white", screen: "#141414", ready: true,
      media: { hi: "media/delivery_green_1080p60.mp4", lo: "media/delivery_green_720p60.mp4", poster: "media/poster_green.jpg" }, camera: "data/camera_green.json" },
    { id: "yellow", name: "Yellow", kit: "#f3c623", ball: "white", screen: "#141414", ready: true,
      media: { hi: "media/delivery_yellow_1080p60.mp4", lo: "media/delivery_yellow_720p60.mp4", poster: "media/poster_yellow.jpg" }, camera: "data/camera_yellow.json" },
  ],
};
