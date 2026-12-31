// Install guide. iPhone: the free App Store app (full screen, haptics).
// iPad can't go full screen from a web page (the app is iPhone-only), so it gets the Share → Add to Home Screen steps.
// Chrome (Android, desktop) can install in one tap through its own prompt.

export const APP_STORE_URL = "https://apps.apple.com/app/id6852942436";

/**
 * Which guide to show.
 * ua: navigator.userAgent; maxTouchPoints: navigator.maxTouchPoints (iPadOS reports a Mac UA);
 * standalone: already running from the Home Screen; canPrompt: Chrome gave us an install prompt;
 * native: this is the App Store app itself.
 * Returns "appstore" (iPhone, also from the Home Screen), "ios-more" (iPad Safari 26+: Share sits inside
 * the ••• menu), "ios", "prompt" or null.
 */
export function installKind({ ua = "", maxTouchPoints = 0, standalone = false, canPrompt = false, native = false } = {}) {
  if (native) return null;
  if (/iPhone|iPod/.test(ua)) return "appstore";
  if (standalone) return null;
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (ipad) {
    const safari = !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
    const version = Number(ua.match(/Version\/(\d+)/)?.[1] ?? 0);
    return safari && version >= 26 ? "ios-more" : "ios";
  }
  return canPrompt ? "prompt" : null;
}

const SHARE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10H6v11h12V10h-2"/></svg>`;
const ADD = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M12 8v8M8 12h8"/></svg>`;
const PHONE = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>`;
const FULL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>`;

/** The guide's HTML for one kind (pictures first, few words). */
export function installHTML(kind) {
  const hide = `<button class="inst-x" data-install-x aria-label="Hide">✕</button>`;
  if (kind === "appstore") {
    return `<a class="inst-go" href="${APP_STORE_URL}" data-store>${PHONE}<b>Get the iPhone app</b><span>free · App Store</span></a>${hide}`;
  }
  if (kind === "prompt") {
    return `<button class="inst-go" data-install>${FULL}<b>Install app</b><span>full screen</span></button>${hide}`;
  }
  const steps = [
    ...(kind === "ios-more" ? [`<span class="key">•••</span>`] : []),
    `<span class="key">${SHARE}</span>`,
    `<span class="key">${ADD}<b>Add to Home Screen</b></span>`,
  ];
  return `<span class="inst-lead">${FULL}<b>Full screen</b></span>${steps.join(`<span class="arr">→</span>`)}${hide}`;
}
