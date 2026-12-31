import { expect, it } from 'vitest';
import { parseAutomation } from '@/services/api/worldAutomation';

function read(kind: string, reason?: string, phase = 'blocked') {
  const entry = { kind, created_at: 1702000000, node_id: 7, facts: reason ? { reason } : null };
  return parseAutomation({ enabled: true, phase, job_node: 7, doses: 0, until_at: 0, server_time: 1702000000,
    diary: [{ kind: phase, created_at: 1702000000, node_id: 7 }, entry] });
}

it('explains delivery waits in the private diary and only for the current stop', () => {
  expect(read('needs_help', 'storage_full')?.hint).toContain('заполнен');
  expect(read('needs_help', 'storage_missing')?.hint).toContain('недоступен');
  expect(read('needs_help', 'storage_full', 'source')?.hint).toBeUndefined();
  expect(read('released', 'insufficient_budget', 'repair')?.diary[1].hint).toContain('на следующую партию');
});

it('accepts old rows and never renders arbitrary server reasons as text', () => {
  for (const reason of [undefined, 'private internal details', 'constructor', '__proto__']) {
    expect(read('needs_help', reason)?.diary[1].hint).toBeUndefined();
  }
  expect(read('released', 'storage_full')?.diary[1].hint).toBeUndefined();
  expect(read('needs_help', 'insufficient_budget')?.hint).toBeUndefined();
  expect(parseAutomation({ enabled: false })).toBeNull();
});
