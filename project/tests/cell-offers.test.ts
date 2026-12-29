import { expect, it } from 'vitest';
import type { WorldMapData } from '../src/entities/world/types';
import type { StorageView } from '../src/services/api/worldStorage';
import { storageCells } from '../src/entities/world/storageInteraction';
import { territoryOffer } from '../src/entities/world/cellSurvey';

const bounds = { width: 5, height: 5, x: -2, y: -2 };
const storage = { storage: { kind: 'placement', node_id: 7, capacity: 25 }, items: [], slots: [] } as unknown as StorageView;
const point = { x: 1, y: 0 };
function yard(remaining = '1.7600', x = 1): WorldMapData {
  const block = { x, y: 0, grid: '1111111111222111111111111', below: [],
    offer: { remaining, known: 25, parts: Array(25).fill('0.0800') } };
  return {
    node_id: 7, items: [], cells: [{ x, y: 0, state: 'discovered' }], can_expand: true,
    pricing: { curve: 'rings', base_price: '2.0000', next_price: '2.0000', paid_cells: 0, currency: 'Cr',
      bulk_minimum: 5, max_quantity: 25, discount_bps: 0, outer_ring_multiplier: 3, single_prices: [{ ring: 1, price: '2.0000' }] },
    exploration: { allowed: true, reason: '', level: 2, max_level_per_node: 3, elixir_quantity: 0,
      survey: { level: 5, maps: [block], blocked: [] } },
  };
}
const slot = (map: WorldMapData) => storageCells(storage, 1, { map, bounds })[0];
it.each([[1, '1.7600'], [2, '10.5600'], [1, '0.7300'], [1, '0.0000']] as const)(
  'uses the same server balance in placement and atlas at x=%i for %s', (x, remaining) => {
    const map = yard(remaining, x);
    expect(territoryOffer(map, [], { x, y: 0 })?.price).toBe(remaining);
    expect(slot(map)).toMatchObject({ price: remaining, purchase: true, available: false });
  });
it('keeps survey progress, distinguishes included yards and rejects a missing offer', () => {
  const map = yard();
  const survey = map.exploration!.survey!;
  survey.maps[0].offer!.known = 3;
  expect(slot(map)).toMatchObject({ known: 3, purchase: false, available: false, price: '1.7600' });
  delete survey.maps[0].offer;
  expect(slot(map).price).toBeNull();
  expect(territoryOffer(map, [point], point)).toBeUndefined();
  map.exploration!.survey = { level: 6, included: true, maps: [], blocked: [] };
  expect(slot(map).price).toBe('0.0000');
  map.exploration!.survey.included = false;
  expect(slot(map).price).toBeNull();
  map.exploration!.survey.level = 7;
  expect(slot(map)).toMatchObject({ purchase: false, price: null, available: false });
});
it('hides restricted offers and retains the old tariff only on a legacy map', () => {
  const map = yard();
  map.exploration!.allowed = false;
  expect(slot(map)).toMatchObject({ price: null, purchase: false, available: false });
  map.exploration!.allowed = true;
  map.can_expand = false;
  expect(slot(map)).toMatchObject({ price: null, purchase: false, available: false });
  map.can_expand = true;
  delete map.exploration!.survey;
  expect(slot(map).price).toBe('2.0000');
  expect(territoryOffer(map, [point], point)).toBeUndefined();
  expect(territoryOffer(map, [], point)?.price).toBe('2.0000');
});
