import { expect, it } from 'vitest';
import { parseAutomation, phases } from '@/services/api/worldAutomation';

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

it('explains a blocked trip, cooldown or daily limit only while waiting', () => {
  for (const [code, label] of [['route_unavailable', 'прохода'], ['work_cooldown', 'восстанавливается'], ['work_limit', 'лимит']]) {
    expect(read('needs_help', code)?.hint).toContain(label);
    expect(read('needs_help', code, 'travel')?.hint).toBeUndefined();
  }
});

it('explains a failed route even before a contract exists', () => {
  const state = { enabled: true, phase: 'blocked', job_node: null, doses: 0, until_at: 0, server_time: 1702000000,
    diary: [{ kind: 'blocked', node_id: 8, created_at: 1702000000, facts: { reason: 'route_unavailable' } }] };
  expect(parseAutomation(state)?.hint).toContain('прохода');
  expect(parseAutomation({ ...state, phase: 'source' })?.hint).toBeUndefined();
});

it('keeps a known work limit visible when the return home also failed', () => {
  expect(read('needs_help', 'work_limit+blocked')?.hint).toContain('лимит');
  expect(read('needs_help', 'unknown+blocked')?.hint).toBeUndefined();
});

it('keeps collecting own supplies distinct from a purchase and a canteen receipt', () => {
  expect(phases.fetch_harvest).toContain('свои припасы');
  expect(phases.buy_supplies).toContain('Купил');
  expect(phases.buy_meal).toContain('поел');
  expect(read('fetch_harvest', undefined, 'sow')?.hint).toBeUndefined();
});

it('shows a completed food haul with the quantity and the recorded wage only', () => {
  const state = parseAutomation({ enabled: true, phase: 'deliver_crop', doses: 0, until_at: 0, server_time: 1702000100, diary: [
    { kind: 'deliver_crop', created_at: 1702000100, node_id: 7, facts: { quantity: 2, earned_cr: '1.5000' } },
    { kind: 'travel', created_at: 1702000000, node_id: 7 },
  ] });
  expect(phases.deliver_crop).toContain('на склад');
  expect(state?.diary[0]).toMatchObject({ quantity: 2, earned: '1.5000' });
  expect(state?.diary[1].earned).toBeNull();
});
