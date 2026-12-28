// Menu colours: "day" (light, easy to read outdoors) or "night" (floodlit green, softer indoors).
// "auto" follows the phone's own light/dark setting. The game screen always stays dark.
// index.html repeats themeFor() in one inline line so the first paint is already in the right colours.

export const MODES = ["auto", "day", "night"];

/** The theme to show for a saved mode; phoneDark = the phone is in dark mode. */
export const themeFor = (mode, phoneDark) => (mode === "day" || mode === "night" ? mode : phoneDark ? "night" : "day");

/** The button cycles Auto → Day → Night → Auto (anything unknown starts again at Auto). */
export const nextMode = (mode) => MODES[(MODES.indexOf(mode) + 1) % MODES.length];

export const THEME_ICON = {
  auto: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path class="fill" d="M12 4a8 8 0 0 1 0 16z"/></svg>`,
  day: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>`,
  night: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>`,
};
export const THEME_NAME = { auto: "Colours: automatic, follows your phone", day: "Colours: day", night: "Colours: night" };
