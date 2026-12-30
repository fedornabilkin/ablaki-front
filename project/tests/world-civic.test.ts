import { describe, expect, it, vi } from 'vitest';
import { panelSignal } from '../src/components/pages/world/atlasWork';
import { civicCell, civicPlace, civicTile, furnishing } from '../src/entities/world/civicArt';
import { parseWorldNode } from '../src/services/api/world';
import type { Build } from '../src/services/api/simpleWorld';
import type { AtlasTile } from '../src/entities/world/campAtlas';

function tile(kind: string) {
  const market = kind === 'market';
  const node = parseWorldNode({
    id: 8, parent_id: 7, root_id: 1, type: market ? 'BUILDING' : 'PLOT', status: 'active',
    visibility: 'public', child_count: 0, name: 'Локация', revision: 1, coordinates: { x: 0, y: 1 },
    details: market ? { building_kind: kind } : { plot_kind: kind },
    actions: [], permissions: { manage: false, administer: false, storage: false },
  });
  return { node, page: { navigation: { breadcrumbs: [{ type: 'SETTLEMENT', id: 7 }, node] } },
    bounds: { x: 3, y: -7, width: 5, height: 5 }, map: { node_id: 8 } } as AtlasTile;
}

describe('civic scenery', () => {
  it('paves the plaza, keeps one centred fountain, a board and benches even off origin', () => {
    const place = civicPlace(tile('square'))!;
    const cells = Array.from({ length: 25 }, (_, i) => civicCell(place, { x: 3 + i % 5, y: -7 + Math.floor(i / 5) })!);
    expect(cells.every(c => c.paved)).toBe(true);
    const ids = cells.map(c => c.decor?.index);
    expect(ids[12]).toBe(8);
    expect(ids.filter(i => i === 8)).toHaveLength(1);
    expect(ids.filter(i => i === 9)).toHaveLength(4);
    expect(ids.filter(i => i === 10)).toHaveLength(1);
    expect(civicCell(place, { x: 0, y: 0 })).toBeUndefined();
  });

  it('keeps market aisles and all four dump motifs stable and separate', () => {
    const cells = (kind: string) => Array.from({ length: 25 }, (_, i) =>
      civicCell(civicPlace(tile(kind))!, { x: i % 5 + 3, y: Math.floor(i / 5) - 7 })!);
    expect(cells('market').filter(c => c.paved)).toHaveLength(9);
    expect(cells('market').map(c => c.decor?.index)).toEqual(expect.arrayContaining([4, 5, 6, 7]));
    expect(cells('dump')).toEqual(cells('dump'));
    expect(cells('dump').map(c => c.decor?.index)).toEqual(expect.arrayContaining([12, 13, 14, 15]));
    expect(cells('dump').some(c => c.paved)).toBe(false);
  });

  it('does not dress a closed, nested, mismatched or virtual map', () => {
    const t = tile('square');
    expect(civicPlace(tile('campsite'))).toBeUndefined();
    expect(civicPlace({ ...t, survey: { source: t, path: [], level: 6 } })).toBeUndefined();
    t.map.node_id++;
    expect(civicPlace(t)).toBeUndefined();
    t.map.node_id--;
    t.node.actions = [{ code: 'open', allowed: false, reasons: [] }];
    expect(civicPlace(t)).toBeUndefined();
    t.node.actions = [];
    t.page.navigation!.breadcrumbs[0].type = 'PLOT';
    expect(civicPlace(t)).toBeUndefined();
  });

  it('uses only fixed equipment sprites, with exact legacy names as fallback', () => {
    const point = { x: 1, y: 1 };
    const equipment = ['bed', 'anvil', 'furnace', 'bench'].map(k => furnishing({ ...point, map_art: 'classic-' + k }));
    expect(new Set(equipment.map(e => e?.box)).size).toBe(4);
    expect(equipment.every(s => s?.sheet === 'civic')).toBe(true);
    expect(furnishing({ ...point, name: 'Кровать' })).toEqual(equipment[0]);
    const table = furnishing({ ...point, name: 'Стол', icon: 'flask' });
    expect(table).toEqual({ sheet: 'workshop', box: '0 940.5 313.5 313.5' });
    expect(furnishing({ ...point, name: 'Стол', map_art: 'classic-alchemy' })).not.toEqual(table);
    expect(furnishing({ ...point, map_art: 'classic-table', icon: 'industry' })).toEqual(table);
    expect(furnishing({ ...point, map_art: 'classic-campfire' })).toEqual({ sheet: 'resources', box: '938 316 316 302' });
    expect(furnishing({ ...point, icon: 'fire' })).toBeUndefined();
    expect(furnishing({ ...point, name: 'Грядка' })).toBeUndefined();
    expect(furnishing({ ...point, map_art: '/foreign.webp', name: 'Кровать' })).toBeUndefined();
  });

  it('requires a current shift and caps the animation at completion or heartbeat expiry', () => {
    const build = { node_id: 5, status: 'building', job_kind: 'repair', required_seconds: 100,
      worked_seconds: 20, server_time: 1000, live_work: [{ last_seen_at: 950, accounted_at: 1000 }] } as Build;
    vi.useFakeTimers();
    try {
      expect(panelSignal(build)).toMatchObject({ id: 5, repair: true, until: Date.now() + 10000 });
      expect(panelSignal({ ...build, worked_seconds: 99 }).until).toBe(Date.now() + 1000);
      expect(panelSignal({ ...build, server_time: 1011 }).until).toBe(Date.now());
      expect(panelSignal({ ...build, live_work: [] }).until).toBe(Date.now());
      expect(panelSignal({ ...build, status: 'completed' }, true).until).toBe(Date.now());
    } finally { vi.useRealTimers(); }
  });
});

it('shares a read-only public service across zoom without hiding an occupied or inaccessible plot', () => {
  const t = tile('square');
  t.offset = { x: 5, y: -5 };
  t.map.bounds = { x: -2, y: -2, width: 5, height: 5 };
  t.map.items = [];
  const offset = { x: 20, y: -20 };
  const closer = civicTile(t, offset)!;
  expect(closer.map.can_expand).toBe(false);
  expect(closer.node).toBe(t.node);
  expect(civicCell(civicPlace(closer)!, offset)!.decor?.action).toBe('forum');
  expect(civicTile(closer, offset)).toBeUndefined();
  const coordinates = { x: -1, y: 1 };
  t.map.equipment_cells = [coordinates];
  expect(civicTile(t, offset)).toBeUndefined();
  t.map.equipment_cells = [];
  t.map.items = [{ ...t.node, id: 99, coordinates, parent_id: 8 }];
  expect(civicTile(t, offset)).toBeUndefined();
  t.map.items = [];
  t.node.actions = [{ code: 'open', allowed: false, reasons: [] }];
  expect(civicTile(t, offset)).toBeUndefined();
});

it('shows a service only when the server enables it and preserves a real bench', () => {
  const t = tile('market');
  t.page.navigation!.breadcrumbs[0].type = 'PLOT';
  expect(civicPlace(t)).toBeUndefined();
  const centre = { x: 5, y: -5 };
  t.node.extensions = ['market'];
  expect(civicCell(civicPlace(t)!, centre)!.decor?.action).toBe('market');
  t.node.details = { building_kind: 'field-kitchen' };
  const seat = { ...centre, x: 6 };
  t.node.extensions = ['kitchen'];
  expect(civicCell(civicPlace(t)!, seat)!.decor?.action).toBe('kitchen');
  t.node.extensions = ['public_workspace'];
  expect(civicCell(civicPlace(t)!, seat)!.decor?.action).toBe('workshop');
  t.map.equipment_cells = [{ x: -1, y: 0, map_art: 'classic-bench' }];
  expect(civicCell(civicPlace(t)!, seat)!.decor).toBeUndefined();
});

import { marketSites, stalls } from '../src/entities/world/marketStalls';
it('deals each stall twice before repeating and preserves all occupied cells', () => {
  const free = ({ x, y }: { x: number; y: number }) => y !== -1;
  const sites = marketSites(free);
  expect(sites).toEqual(marketSites(free));
  expect(sites.size).toBe(12);
  expect(sites.has('1,-1')).toBe(false);
  expect([...sites.values()]).toEqual([...stalls, ...stalls]);
  expect(new Set(stalls.map(s => s.icon)).size).toBe(6);
});
