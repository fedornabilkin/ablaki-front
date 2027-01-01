import { describe, expect, it } from 'vitest';
import { parseFreight } from '../src/services/api/worldFreight';
import { checkDirectReceipt } from '../src/services/api/worldCommandReceipt';

const token = 'a'.repeat(64);
const view = { state: 'loading', fee: '3.2500', quantity: 0, distance_mm: 4220030, seconds: 2814,
  until: 10020, role: 'buyer', price: '12.5000', total: '15.7500', fare: '3.2500', expires_at: 40000, book: token };

describe('District freight', () => {
  it('accepts one full or a second half fare and a delivered serving', () => {
    expect(parseFreight(view).trip?.order?.total).toBe('15.7500');
    expect(parseFreight({ ...view, quantity: 1, fare: '1.6250', total: '14.1250' }).trip?.order?.token).toBe(token);
    expect(parseFreight({ unpack: token, eat_by: 40000 }).meal?.expiresAt).toBe(40000);
  });
  it('rejects stale shares, forged amounts, excess capacity and reservations in transit', () => {
    for (const change of [{ quantity: 1 }, { quantity: 2 }, { total: '0.0100' }, { fee: '2.0000' }, { book: 'abc' },
      { role: 'carrier' }, { state: 'walking', quantity: 1 }, { seconds: 0 }, { haul: token }])
      expect(() => parseFreight({ ...view, ...change })).toThrow();
  });
  it('preserves the command key when a debit, token, or target is uncertain', () => {
    const body = { code: 'dry-carrot', kitchen_node_id: 20, action: 'book', token };
    const reply = { operation_id: token.slice(0,32), pantry_action: 'book', token, held_cr: view.total, changed_node_ids: [20, 5] };
    expect(() => checkDirectReceipt('economy/food', body, reply)).not.toThrow();
    for (const change of [{ token: 'b'.repeat(64) }, { held_cr: null }, { changed_node_ids: [5] }, { pantry_action: 'haul' }])
      expect(() => checkDirectReceipt('economy/food', body, { ...reply, ...change })).toThrow();
  });
});
