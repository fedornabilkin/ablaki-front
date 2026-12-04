import assert from 'node:assert/strict';
import { test } from 'node:test';
import { published } from './wait-for-backend.mjs';
test('paired frontend waits for the exact published API in its environment', async () => {
  const sha='a'.repeat(40);
  async function check(conclusion, status='in_progress', actual=sha) {
    const answers=[{workflow_runs:[{head_sha:sha,head_branch:'test',id:10,run_attempt:1,status,html_url:'run'}]},
      {jobs:[{name:'Deploy backend to test',conclusion}]}, {object:{sha:actual}}];
    return published('test',sha,async () => answers.shift());
  }
  assert.equal(await check(null),false);
  assert.equal(await check('success'),true);
  await assert.rejects(check('failure','completed'));
  await assert.rejects(check('success','completed','b'.repeat(40)));
  assert.equal(await published('production',sha,async()=>({workflow_runs:[]})),false);
});
