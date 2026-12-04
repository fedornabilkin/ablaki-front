import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export async function published(target, sha, read) {
  if (!['production','test'].includes(target) || !/^[a-f0-9]{40}$/.test(sha)) throw new Error('Invalid paired backend');
  const branch = target === 'production' ? 'master' : 'test';
  const runs = await read(`actions/workflows/backend.yml/runs?event=push&branch=${branch}&head_sha=${sha}&per_page=5`);
  const run = runs.workflow_runs.find(r => r.head_sha === sha && r.head_branch === branch);
  if (!run) return false;
  const {jobs} = await read(`actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
  const deploy = jobs.find(j => j.name === `Deploy backend to ${target}`);
  if (deploy?.conclusion === 'success') {
    const ref = await read('git/ref/heads/'+branch);
    if (ref.object.sha !== sha) throw new Error('Backend advanced during the paired release');
    return true;
  }
  if (run.status === 'completed' || ['failure','cancelled','timed_out'].includes(deploy?.conclusion)) {
    throw new Error('Required backend deployment did not succeed: '+run.html_url);
  }
  return false;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { GH_TOKEN: token, DEPLOY_TARGET: target, REQUIRED_BACKEND: sha } = process.env;
  const read = async path => {
    const url = 'https://api.github.com/repos/fedornabilkin/ablaki/'+path;
    const options = {headers: {Accept:'application/vnd.github+json'}, redirect:'error', signal:AbortSignal.timeout(6000)};
    const request = token ? {...options,headers:{...options.headers,Authorization:'Bearer '+token}} : options;
    let response = await fetch(url, request);
    // A token scoped to the frontend repo may be denied access to public Actions in the backend repo.
    if (token && [403,404].includes(response.status)) response = await fetch(url, options);
    if (!response.ok) throw new Error('Backend release lookup returned HTTP '+response.status);
    return response.json();
  };
  const end = Date.now()+600000;
  while (!await published(target,sha,read)) {
    if (Date.now() >= end) throw new Error('Timed out waiting for the required backend');
    await new Promise(resolve => setTimeout(resolve,4000));
  }
  const stat = await fetch(new URL('v1/stat',process.env.VITE_API_URL), {redirect:'error', signal:AbortSignal.timeout(6000)});
  if (!stat.ok || !Number.isInteger((await stat.json()).users)) throw new Error('Published API statistics failed the anonymous smoke check');
  console.log(`Confirmed ${target} backend ${sha} before frontend activation`);
}
