import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateBuild } from './deployment-target.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
export function identity(env) {
  const { DEPLOY_TARGET: target, SOURCE_SHA: sha, VITE_API_URL: api, VITE_WS_URL: ws = '' } = env;
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Invalid source SHA');
  validateBuild({ target, apiUrl: api, productionApiUrl: env.PRODUCTION_API_URL });
  return { target, sha, api, ws, socketOrigin: target === 'test' ? api : '', mocks: '0' };
}
export const candidateName = config => `prepared-${config.target}-${config.sha}-${digest(JSON.stringify(config)).slice(0,20)}`;

export function pack(config, dist, output) {
  mkdirSync(output, { recursive: true });
  const filename = `frontend-${config.sha}.tar.gz`;
  writeFileSync(join(dist, 'deploy-version.txt'), config.sha+'\n');
  execFileSync('tar', ['-czf', resolve(output, filename), '-C', dist, '.']);
  const checksum = digest(readFileSync(join(output, filename)));
  writeFileSync(join(output, filename+'.sha256'), checksum+'  '+filename+'\n');
  writeFileSync(join(output, 'package.json'), JSON.stringify({ config, checksum }));
}

export function verify(config, output) {
  const manifest = JSON.parse(readFileSync(join(output, 'package.json'), 'utf8'));
  const archive = join(output, `frontend-${config.sha}.tar.gz`);
  if (candidateName(config) !== candidateName(manifest.config) || manifest.checksum !== digest(readFileSync(archive))
      || readFileSync(archive+'.sha256', 'utf8').trimEnd() !== manifest.checksum+'  '+basename(archive)) {
    throw new Error('Frontend release configuration or checksum differs');
  }
}

export async function lookup(config, env, fetcher = fetch) {
  const api = async path => {
    const response = await fetcher(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/${path}`, {
      headers: { Authorization: 'Bearer '+env.GH_TOKEN }, signal: AbortSignal.timeout(4000), redirect: 'error',
    });
    if (!response.ok) throw new Error('Candidate lookup unavailable');
    return response.json();
  };
  const { workflow_runs: runs } = await api(`actions/workflows/frontend-candidate.yml/runs?event=push&status=success&head_sha=${config.sha}&per_page=5`);
  for (const run of runs) {
    if (run.head_sha !== config.sha || run.head_repository?.full_name !== env.GITHUB_REPOSITORY
        || !run.head_branch.startsWith('feature/') || run.conclusion !== 'success') continue;
    const { artifacts } = await api(`actions/runs/${run.id}/artifacts`);
    if (artifacts.some(a => !a.expired && a.name === candidateName(config))) return run.id;
  }
  return '';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [mode, dir, output] = process.argv.slice(2);
  const config = identity(process.env);
  if (mode === 'pack') pack(config, dir, output);
  else if (mode === 'verify') verify(config, dir);
  else if (mode === 'name' || mode === 'lookup') {
    const name = candidateName(config);
    let run = '';
    if (mode === 'lookup') {
      try { run = await lookup(config, process.env); }
      catch { console.log('Preparing frontend locally in this run.'); }
    }
    appendFileSync(process.env.GITHUB_OUTPUT, `name=${name}\nrun=${run}\n`);
  } else throw new Error('Unknown package operation');
}
