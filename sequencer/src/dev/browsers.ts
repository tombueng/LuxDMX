// The browsers the app is for (README "Which browsers", public/too-old.js): Chrome/Edge 111, Safari and
// iOS 16.2, Firefox 113. lightningcss (vite.config.ts) writes the prefixes they still need, in the dev
// server and in the build, so a plain `user-select: none` also comes out as the `-webkit-user-select`
// Safari reads (R48-3: the dev server wrote none, and a held tile or cue card selected its words on an
// iPad). As lightningcss counts versions: major << 16 | minor << 8.
export const CSS_TARGETS = { chrome: 111 << 16, edge: 111 << 16, firefox: 113 << 16, safari: (16 << 16) | (2 << 8), ios_saf: (16 << 16) | (2 << 8) };
