// What kind of device and browser this is, for the texts that differ by it (R42-1, R42-9) and the
// few things that work differently (the box page as a tab, Silent Mode, the Home Screen's own
// storage). Never used to switch a feature off: only to say the right thing.
//
// 'apple': an iPhone or iPad. Every browser there is Safari underneath (Chrome and Edge too), so
// they share its limits: no Web MIDI, a new window opens as a tab, a tab that isn't on screen is
// stopped, Silent Mode mutes web audio, the Home Screen app keeps its own storage. An iPad asks
// for the desktop site and says "Macintosh": the touch points give it away.
// 'android': Chrome on an Android phone or tablet: windows are tabs too, a background tab is slowed
// and may be frozen, the pop-up note is a bar at the bottom.
// 'desktop': a computer (Windows, Mac, Linux, a Chromebook): windows are windows.
export type Kind = 'apple' | 'android' | 'desktop';
export interface Nav { userAgent: string; maxTouchPoints?: number }

const here = (): Nav | undefined => (typeof navigator === 'undefined' ? undefined : navigator);

export function kindOf(n: Nav | undefined = here()): Kind {
  if (!n) return 'desktop';
  const ua = n.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && (n.maxTouchPoints ?? 0) > 1)) return 'apple';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}
export const appleTouch = (n?: Nav) => kindOf(n) === 'apple';
// The box's page opens as a tab here, and a tab off screen is slowed or stopped (R42-1)
export const boxPageIsTab = (n?: Nav) => kindOf(n) !== 'desktop';

// Opened from the Home Screen (or installed as an app)
export function standalone(): boolean {
  try {
    if (typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches) return true;
    return !!(typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone);
  } catch { return false; }
}

// Whether the page can be put into full screen at all (an iPhone can't, older iPads can't)
export function canFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const enabled = (document as Document & { webkitFullscreenEnabled?: boolean }).fullscreenEnabled ?? (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled;
  return (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function') && enabled !== false;
}

// "How this browser does it", for the help texts. One place, so they don't drift apart again.
export type Topic = 'popups' | 'mic' | 'midi' | 'fullscreen';
export const HOW: Record<Topic, Record<Kind, string>> = {
  popups: {
    desktop: 'Allow pop-ups for this page: the small icon at the right end of the address bar (a window with a red mark), then Always allow.',
    apple: 'Allow pop-ups: on an iPad or iPhone that\'s in Settings, Apps, Safari, then turn off Block Pop-ups (every browser there follows it).',
    android: 'Allow pop-ups: Chrome says "Pop-up blocked" in a bar at the bottom, tap Always show. Or the ⋮ menu, Settings, Site settings, Pop-ups and redirects.',
  },
  // (a clause: the music follower says "Can't listen: " before it)
  mic: {
    desktop: 'the browser said no to the microphone: click the icon left of the address, allow it, then tap ♪ again',
    apple: 'Safari said no to the microphone: tap aA left of the address, Website Settings, Microphone, Allow (or Settings, Apps, Safari, Microphone), then tap ♪ again',
    android: 'Chrome said no to the microphone: tap the icon left of the address, Permissions, Microphone, Allow, then tap ♪ again',
  },
  midi: {
    desktop: 'This browser has no MIDI: Chrome and Edge on a computer do.',
    apple: 'An iPad or iPhone has no MIDI in any browser (Chrome and Edge there are Safari underneath). Run the show on a computer with Chrome or Edge for a controller; the tablet can be its remote (the box\'s phone page).',
    android: 'This browser has no MIDI here: Chrome on Android does (the controller on a USB OTG adapter).',
  },
  fullscreen: {
    desktop: 'This browser can\'t go full screen here.',
    apple: 'This iPad or iPhone can\'t put a web page into full screen. Put the app on the Home Screen (Share, Add to Home Screen): opened from there it has the whole screen.',
    android: 'This browser can\'t go full screen here: install the app (⋮ menu, Add to Home screen) to get the whole screen.',
  },
};
export const how = (t: Topic, n?: Nav) => HOW[t][kindOf(n)];

// The box's page beside the app, so the tablet keeps both running (R42-1)
export const SIDE_BY_SIDE: Record<Exclude<Kind, 'desktop'>, string> = {
  apple: 'On an iPad: tap the three dots at the top of the screen, then Split View, and pick the Safari window with the box page. Or drag the box page\'s tab to the left or right edge of the screen. Both pages stay on screen and keep running.',
  // (R52-8: the box page opens as a tab of the same Chrome window, and one window can't be in both
  // halves: it needs a window of its own first)
  android: 'On an Android tablet the box page is a tab in the same Chrome window, so first give it a window of its own: in that tab, Chrome\'s ⋮ menu, Move to other window (or in the tab overview, the tab\'s ⋮, Open in new window); on Android 12L and newer you can also drag the tab to the edge of the screen. Then open Recent apps, tap the Chrome icon at the top of its card, Split screen, and pick the other Chrome window for the other half. Both pages stay on screen and keep running.',
};

// iOS/iPadOS: web audio follows Silent Mode unless the page says it plays media (Safari 16.4/17 on:
// navigator.audioSession). Set before the first AudioContext; false where the browser has no such
// thing (then Silent Mode may mute the songs, and the sound check says so on Apple devices, R42-3).
export function audioForPlayback(): boolean {
  try {
    const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (!s) return false;
    if (s.type !== 'playback') s.type = 'playback';
    return true;
  } catch { return false; }
}
