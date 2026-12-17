import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

test('OBS cold start: a fresh browser process recovers the current song when the backend starts later', {
  skip: process.env.GITHUB_ACTIONS !== 'true' && !process.env.ISLAND_TEST_BROWSER,
  timeout: 90000,
}, async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('../scripts/check-obs-start.mjs', import.meta.url))], { timeout: 85000 });
  assert.match(stdout, /OBS-Kaltstart: neuer Browserprozess startet ohne Backend/);
  assert.match(stdout, /YouTube: echte DOM-Abfragen, Quellenwechsel im selben Widget/);
});
