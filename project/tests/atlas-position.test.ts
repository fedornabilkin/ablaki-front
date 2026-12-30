import { expect, it } from 'vitest';
import { atlasPosition } from '../src/entities/world/atlasPosition';
import { parsePresence } from '../src/services/api/worldPresence';
import type { AtlasTile } from '../src/entities/world/campAtlas';
import type { WorldNode } from '../src/entities/world/types';

const bounds = { x: -2, y: -2, width: 5, height: 5 };
const chain = ['Мир','Страна','Регион','Город','Стоянка','Шалаш'].map((label, i) => ({
  id: i + 1, parent_id: i || null, status: 'active', label, coordinates: { x: -1, y: 1 },
  type: i === 4 ? 'PLOT' : 'BUILDING', details: i === 4 ? { plot_kind: 'campsite' } : {},
} as WorldNode));
function tile(depth: number) {
  return { node: chain[depth], offset: { x: 5, y: 0 }, bounds: { ...bounds, x: 3 },
    page: { navigation: { breadcrumbs: chain.slice(0, depth + 1) } },
    map: { bounds, items: chain.slice(depth + 1, depth + 2), cells: [{ x: 0, y: 0, state: 'open' }] },
  } as AtlasTile;
}
const current = { node_id: 6, node_name: 'Шалаш', revision: 42 };
function location(path?: unknown[]) {
  return parsePresence({ enabled: true, items: [], current: { ...current, map_path: path } }).current;
}
it('projects the accessible child in the loaded layer and only a bound centre inside the shelter', () => {
  const here = location([1, 2, 3, 4, 5, 6]);
  for (let i = 0; i < 5; i++) {
    expect(atlasPosition([tile(i)], here)).toEqual({ point: { x: 4, y: 1 }, label: chain[i+1].label, id: i+2 });
  }
  const t = tile(5);
  t.map.centre_node_id = 6;
  expect(atlasPosition([t], here)?.point).toEqual(t.offset);
  t.map.centre_node_id = null;
  expect(atlasPosition([t], here)).toBeUndefined();
});
it('never infers a location from an inaccessible branch, virtual subdivision or invalid path', () => {
  for (const path of [[], [1, 5, 5, 6], [1, 5, -1, 6], [1, 5, '6'], [1, 6, 5]]) {
    expect(atlasPosition([tile(4)], location(path))).toBeUndefined();
  }
  const t = tile(4);
  expect(atlasPosition([t], location())?.id).toBe(6);
  expect(atlasPosition([tile(3)], location())).toBeUndefined();
  expect(atlasPosition([{ ...t, survey: { level: 6, source: t, path: [] } }], location())).toBeUndefined();
  t.map.items = [{ ...chain[5], actions: [{ code: 'open', allowed: false, reasons: [] }] }];
  expect(atlasPosition([t], location([1, 2, 3, 4, 5, 6]))).toBeUndefined();
});
