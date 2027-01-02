import { describe, expect, it } from 'vitest';
import { parseEstate } from '../src/services/api/worldEstate';
import { checkDirectReceipt } from '../src/services/api/worldCommandReceipt';

function offer() {
  const credit = { fee: '1.0000', goods: { 'classic-plank': 1 }, verified: true };
  const parts = Array.from({ length: 6 }, (_, i) => ({ number: i + 1, fee: '0.5000', goods: { 'classic-plank': 1 } }));
  return { kind: 'estate', site_id: 102, house_id: 107, homes: [{ id: 107, label: 'Дом' }], cell: null, build_id: 105, working: false,
    done: false, paused: false, at_site: true, may_pause: true, changed: false, action: 'part', count: 2, full: { fee: '4.0000', goods: { 'classic-plank': 7 } },
    credited: credit, paid: { fee: '1.0000', goods: { 'classic-plank': 2 } }, left: { fee: '2.0000', goods: { 'classic-plank': 4 } },
    receipts: parts.slice(0, 2), parts: parts.slice(2), token: 'b'.repeat(64), version: 12, work_to: 400, total_seconds: 1200, worked_seconds: 400,
    budget: '4.0200', personal: '0.0000' };
}

describe('Estate statement', () => {
  it('credits the home only once, with four outstanding parts', () => {
    const data = parseEstate(offer(), 102);
    expect(data.parts[data.count].number).toBe(3);
    expect(data.paid.fee).toBe('1.0000');
    expect(data.credited.fee).toBe('1.0000');
    expect(data.left.goods).toEqual({ 'classic-plank': 4 });
  });
  it('rejects a stale scope, missing receipt, wrong fee or material mismatch', () => {
    expect(() => parseEstate(offer(), 101)).toThrow();
    const input = offer();
    expect(() => parseEstate({ ...input, receipts: [] }, 102)).toThrow();
    expect(() => parseEstate({ ...input, token: '' }, 102)).toThrow();
    input.left.fee = '2.0001';
    expect(() => parseEstate(input, 102)).toThrow();
    const next = offer();
    next.receipts[1].goods['classic-plank']++;
    expect(() => parseEstate(next, 102)).toThrow();
  });
  it('keeps the operation pending until the server confirms the requested project', () => {
    const path = 'nodes/102/estate', input = { action: 'part' };
    const row = { operation_id: 'a'.repeat(32), changed_node_ids: [102, 107], estate_action: 'part', number: 3, build_id: 105, price: '0.5000' };
    expect(() => checkDirectReceipt(path, input, row)).not.toThrow();
    expect(() => checkDirectReceipt(path, { action: 'resume' }, row)).toThrow();
    expect(() => checkDirectReceipt(path, input, { ...row, number: 7 })).toThrow();
    expect(() => checkDirectReceipt(path, input, { ...row, changed_node_ids: [104] })).toThrow();
  });
});

it('rejects mismatched facilities and preserves old offers', () => {
  const original = offer();
  expect(parseEstate(original, 102).facilities).toEqual([]);
  expect(() => parseEstate({ ...original, improvements: [{}] }, 102)).toThrow();
  const input = { action: 'improve', choice: 'water-source' };
  const row = { operation_id: 'a'.repeat(32), changed_node_ids: [102, 120], estate_action: 'improve', choice: input.choice,
    facility_id: 120, price: '0.0000' };
  checkDirectReceipt('nodes/102/estate', input, row);
  for (const change of [{ choice: 'warehouse' }, { facility_id: 101 }, { changed_node_ids: [120] }]) {
    expect(() => checkDirectReceipt('nodes/102/estate', input, { ...row, ...change })).toThrow();
  }
});
