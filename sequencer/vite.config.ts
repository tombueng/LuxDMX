import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { holdWhileBusy } from './src/dev/holdWhileBusy.ts';
import { CSS_TARGETS } from './src/dev/browsers.ts';
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

// This build's id: when, and from which commit (LUXDMX_BUILD sets it, for the update e2e). The app
// shows it, and the service worker carries it: a new id is a new worker, which is how an installed
// app learns there's an update (public/sw.js, src/pwa.ts).
const BUILD = process.env.LUXDMX_BUILD || (() => {
  let rev = '';
  try { rev = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a checkout */ }
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}${rev ? ` ${rev}` : ''}`;
})();
// The newest LuxDMX Link, from its own source: the app knows it even where the downloads aren't
// built (a dev copy), so an old Link is said everywhere, not only with pyro in the show
const LINK_VERSION = (() => { try { return readFileSync(new URL('./link/main.go', import.meta.url), 'utf8').match(/^(?:const|var) version = "([^"]+)"/m)?.[1] ?? ''; } catch { return ''; } })();
// The service worker gets this build's id and its files to keep (it's copied from public/ as it is)
function serviceWorker(): Plugin {
  let cfg: ResolvedConfig;
  return {
    name: 'luxdmx-sw', apply: 'build',
    configResolved(c) { cfg = c; },
    closeBundle() {
      const out = cfg.build.outDir, sw = join(out, 'sw.js'), dir = join(out, cfg.build.assetsDir);
      if (!existsSync(sw)) return;
      const files = existsSync(dir) ? readdirSync(dir).filter((f) => !f.endsWith('.map')).map((f) => `./${cfg.build.assetsDir}/${f}`) : [];
      const text = readFileSync(sw, 'utf8').replace("const BUILD = 'dev';", `const BUILD = ${JSON.stringify(BUILD)};`).replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(files)};`);
      writeFileSync(sw, text);
    },
  };
}

// The start chunk has a budget (R52-5: it had grown back from 1.83 MB to 2.01 MB, a weak computer
// parses all of it before the first screen). A build over it fails and says by how much: put what
// the first screen doesn't need behind lazy() (ui/lazy.svelte.ts) or a dynamic import.
export const START_BUDGET = 1_900_000;
function startBudget(): Plugin {
  return {
    name: 'luxdmx-start-budget', apply: 'build',
    generateBundle(_o, bundle) {
      for (const c of Object.values(bundle)) {
        if (c.type !== 'chunk' || !c.isEntry || !c.fileName.endsWith('.js') || c.fileName.includes('worker')) continue;
        const n = Buffer.byteLength(c.code);
        if (n > START_BUDGET) this.error(`The start chunk ${c.fileName} is ${(n / 1e3).toFixed(0)} kB, over its budget of ${START_BUDGET / 1e3} kB (vite.config.ts START_BUDGET): load what the first screen doesn't need lazily`);
      }
    },
  };
}

export default defineConfig({
  base: './',
  // (in the dev server and the e2e too, not only in the build: they show what an iPad gets)
  css: { transformer: 'lightningcss', lightningcss: { targets: CSS_TARGETS } },
  plugins: [svelte(), holdWhileBusy(), serviceWorker(), startBudget()],
  define: { 'import.meta.env.VITE_BUILD': JSON.stringify(BUILD), 'import.meta.env.VITE_LINK_VERSION': JSON.stringify(LINK_VERSION) },
  // Everything the start needs in one file (R37-7): the views and dialogs that aren't on the first
  // screen are fetched when wanted (ui/lazy.svelte.ts), and what they share with the start would else
  // come as a dozen small files, each a round trip on a slow line. (`$initial`: statically imported
  // from the entry.)
  build: { cssMinify: 'lightningcss', rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'start', tags: ['$initial'] }] } } } },
  // Its own dependency cache per dev server (the e2e runs start their own on other ports): servers
  // sharing one rebuild it under each other's feet and a lazy chunk (the 3D stage) fails to load.
  ...(process.env.VITE_CACHE_DIR ? { cacheDir: process.env.VITE_CACHE_DIR } : {}),
  // three's add-ons the 3D stage loads lazily: bundled at start, not discovered mid-test (that
  // reloads the page under a running test)
  optimizeDeps: { include: ['three', 'three/examples/jsm/controls/OrbitControls.js', 'three/examples/jsm/controls/TransformControls.js',
    'three/examples/jsm/postprocessing/EffectComposer.js', 'three/examples/jsm/postprocessing/RenderPass.js', 'three/examples/jsm/postprocessing/UnrealBloomPass.js',
    'three/examples/jsm/postprocessing/OutputPass.js', 'three/examples/jsm/postprocessing/Pass.js', 'three/examples/jsm/environments/RoomEnvironment.js',
    'three/examples/jsm/geometries/RoundedBoxGeometry.js', 'three/examples/jsm/utils/BufferGeometryUtils.js', 'three/examples/jsm/loaders/GLTFLoader.js'] },
  // Build and test output isn't source: changes there mustn't reload open dev pages (the offline
  // e2e builds the app while other tests or people use the dev server).
  server: { watch: { ignored: ['**/dist/**', '**/dist-*/**', '**/test-results/**', '**/playwright-report/**'] } },
  // app-level tests load the real app (Svelte runes) in happy-dom: Svelte's browser build
  ...(process.env.VITEST ? { resolve: { conditions: ['browser'] } } : {}),
  // (an app-level test's first import is the whole app: seconds on a busy machine)
  test: { testTimeout: 30000, include: ['src/**/*.test.ts'], server: { deps: { inline: [/svelte/] } } },
});
