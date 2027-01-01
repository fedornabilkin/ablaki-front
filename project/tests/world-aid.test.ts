import { describe, expect, it } from 'vitest';
import { aidQuote, parseAid } from '../src/services/api/worldAid';
import { checkDirectReceipt } from '../src/services/api/worldCommandReceipt';

const token = 'b'.repeat(64);
const view = { market: true, enabled: true, standing: 'active', cap: '6.0000', balance: '2.0030',
  meal: 48, night: 120, token, quote: { personal: '7.1000', share: '0.9000', status: 'available' } };
describe('District support', () => {
  it('checks the sum and exact positive subsidy without floats', () => {
    expect(parseAid(view,'8.0000').quote?.personal).toBe('7.1000');
    for (const bad of [{ share: '0.9001' }, { personal: '0' }, { status: 'covered' }, { share: -10 }])
      expect(() => aidQuote({ ...view.quote, ...bad }, '8.0000')).toThrow();
    for (const bad of [{ enabled: false }, { token: 'a' }, { meal: 49 }, { night: 121 }])
      expect(() => parseAid({ ...view,...bad },'8.0000')).toThrow();
  });
  it('rejects a different decision or unknown payment receipt', () => {
    const consent = { code: 'dry-carrot', kitchen_node_id: 9, action: 'aid_join', token };
    const receipt = { token, operation_id: token.slice(0,32), pantry_action: 'aid_join', changed_node_ids: [9] };
    expect(() => checkDirectReceipt('economy/food', consent, receipt)).not.toThrow();
    expect(() => checkDirectReceipt('economy/food', consent, { ...receipt, pantry_action: 'aid_leave' })).toThrow();
    const purchase = { code: 'district-meal', kitchen_node_id: 9, purchase: { unit_price:'8.0000', share:'0.9000' }, health_revision: 0 };
    const meal = { changed_node_ids: [9], health:{ revision:1 }, paid_cr:'8.0000', serving:view.quote, consumed_quantity:1 };
    expect(() => checkDirectReceipt('economy/food', purchase, meal)).not.toThrow();
    expect(() => checkDirectReceipt('economy/food', purchase, { ...meal, serving: { share: '0.8000',personal:'7.2000' } })).toThrow();
  });
});
