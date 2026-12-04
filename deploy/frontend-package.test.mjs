import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { candidateName, identity, lookup, pack, verify } from './frontend-package.mjs';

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

test('reuse requires a green candidate workflow and an unexpired matching package', async () => {
  const sha = 'a'.repeat(40);
  const env = { GITHUB_REPOSITORY: 'owner/frontend', GH_TOKEN: 'fixture' };
  const config = identity({ DEPLOY_TARGET: 'test', SOURCE_SHA: sha, VITE_API_URL: 'http://stage.invalid/' });
  const successful = { id: 501, head_sha: sha, head_repository: { full_name: env.GITHUB_REPOSITORY },
    head_branch: 'feature/inbox', conclusion: 'success' };
  const archive = { name: candidateName(config), expired: false };
  for (const [run, artifact, expected] of [
    [successful, archive, 501],
    [{ ...successful, conclusion: 'failure' }, archive, ''],
    [{ ...successful, head_sha: 'b'.repeat(40) }, archive, ''],
    [{ ...successful, head_repository: { full_name: 'other/frontend' } }, archive, ''],
    [{ ...successful, head_branch: 'test' }, archive, ''],
    [successful, { ...archive, expired: true }, ''],
    [successful, { name: candidateName({ ...config, target: 'production' }) }, ''],
  ]) {
    const fetcher = async url => {
      const request = new URL(url);
      if (request.pathname.endsWith('/frontend-candidate.yml/runs')) {
        assert.equal(request.searchParams.get('event'), 'push');
        assert.equal(request.searchParams.get('head_sha'), sha);
        return Response.json({ workflow_runs: [run] });
      }
      assert.equal(request.pathname, '/repos/owner/frontend/actions/runs/501/artifacts');
      return Response.json({ artifacts: [artifact] });
    };
    assert.equal(await lookup(config, env, fetcher), expected);
  }
});
