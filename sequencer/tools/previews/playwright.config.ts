// Renders the start dialog's preview pictures (public/previews/*.webp) from the 3D stage itself:
//   PW_PORT=5218 FAKE_PORT=8241 npx playwright test -c tools/previews [-g "Festival"]
// Not a test: a tool, run by hand when a demo or template changes the way it looks.
import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import base from '../../playwright.config';
const root = fileURLToPath(new URL('../..', import.meta.url));
const servers = (Array.isArray(base.webServer) ? base.webServer : [base.webServer!]).map((w) => ({ ...w, cwd: root }));
export default defineConfig({ ...base, webServer: servers, testDir: '.', testMatch: 'render.spec.ts', retries: 0, workers: 1, timeout: 240_000,
  use: { ...base.use, viewport: { width: 1280, height: 720 }, launchOptions: { ...base.use?.launchOptions, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } } });
