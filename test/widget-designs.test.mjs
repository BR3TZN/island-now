import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
test('Widget editor and every design render and operate in an isolated real browser', {
  skip: process.env.GITHUB_ACTIONS !== 'true' && !process.env.ISLAND_TEST_BROWSER,
  timeout: 150000,
}, async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('../scripts/check-widget-designs.mjs', import.meta.url))], { timeout: 145000 });
  assert.match(stdout, /Widget-Editor: alle Designs bei drei Breiten/);
});
