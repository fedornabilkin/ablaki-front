import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { identity, pack, verify } from './frontend-package.mjs';

test('archives can be reused only for the checked commit and environment', t => {
  const root = mkdtempSync(join(tmpdir(), 'frontend-package-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dist = join(root, 'dist'), output = join(root, 'package');
  mkdirSync(dist);
  writeFileSync(join(dist, 'index.html'), 'test build');
  const config = identity({ DEPLOY_TARGET: 'test', SOURCE_SHA: 'a'.repeat(40),
    VITE_API_URL: 'http://test.invalid/', VITE_WS_URL: 'ws://test.invalid/ws' });
  pack(config, dist, output);
  verify(config, output);
  verify(config, output);
  for (const change of [{target:'production'}, {sha:'b'.repeat(40)}, {ws:'wss://another.invalid/ws'}, {api:'https://api.ablakin.ru/'}]) {
    assert.throws(() => verify({...config, ...change}, output));
  }
  appendFileSync(join(output, `frontend-${config.sha}.tar.gz`), 'corrupt');
  assert.throws(() => verify(config, output), /checksum/);
});
