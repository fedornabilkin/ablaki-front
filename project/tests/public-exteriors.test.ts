import { afterEach, expect, it, vi } from 'vitest';
import { accessible, zoomTarget } from '../src/entities/world/mapZoom';
import { ExteriorAddresses } from '../src/entities/world/publicAtlasQuery';
import { objectArt } from '../src/entities/world/mapArt';
import { loadPublicAtlas, publicScreen } from '../src/services/api/publicAtlas';
vi.mock('@/config/config', () => ({ default: { makeApiUrl: (path: string) => '/api/' + path } }));
afterEach(() => vi.unstubAllGlobals());

const bounds = { x: -2, y: -2, width: 5, height: 5 };
const world = { id: 1, type: 'WORLD' as const, label: 'Мир', map: bounds, coordinates: { x: 0, y: 0 }, status: 'active',
  footprint: null, map_kind: null, plot_kind: null, working: false };
const city = { ...world, id: 4, type: 'SETTLEMENT' as const, label: 'Город' };
const data = {
  path: [world, city], items: [], cells: [-1, 1].map(x => ({ x, y: 0, state: 'open' as const })),
  exteriors: [-1, 0, 1].map(x => ({ x, y: 0, yard: { bounds, items: [
    { x: 0, y: 0, kind: x > 0 ? 'shelter' : 'garden', id: 888, owner_user_id: 41, name: 'private' },
    { x: 1, y: 1, yard: { bounds, items: [] } }, { x: 5, y: 6 },
  ] } })),
};

it('shows two camps on public anchors and stops at facades without using private IDs', () => {
  const keys = new ExteriorAddresses();
  const page = publicScreen(data, 4, keys);
  const { items } = page.map!;
  expect(items).toHaveLength(2);
  expect(new Set(items.map(item => item.id)).size).toBe(2);
  for (const plot of items) {
    expect(zoomTarget(page.navigation!.node, page.map!, 2, 1, plot.coordinates)).toBe(plot.id);
    const view = publicScreen(data, 4, keys, plot.id);
    expect(view.map!.items).toHaveLength(2);
    const [home, hidden] = view.map!.items;
    expect(objectArt(home)).toBeDefined();
    expect(home.details.map_kind).toBe(plot.coordinates.x > 0 ? 'shelter' : 'garden');
    expect(hidden.label).toBe('Закрытый объект');
    for (const obj of [home, hidden]) {
      expect(accessible(obj)).toBe(false);
      expect(zoomTarget(plot, view.map!, 2, 1, obj.coordinates)).toBeUndefined();
      expect(obj.id).toBeLessThan(0);
      expect(obj.permissions.manage).toBe(false);
    }
    expect(JSON.stringify(view)).not.toMatch(/888|owner_user_id|private/);
    expect(zoomTarget(plot, view.map!, .5, -1)).toBe(4);
  }
});

it('uses a fresh public parent after navigation or revocation, coalesces pending reads only', async () => {
  const keys = new ExteriorAddresses();
  const link = { atlas: '4', yard: '-1,0', utm_source: 'telegram' };
  const id = keys.from(link)!;
  expect(keys.query(id, { ...link, token: 'never', camera: 'old' })).toEqual(link);
  const get = vi.fn().mockResolvedValue({ ok: true, json: async () => data });
  vi.stubGlobal('fetch', get);
  const [, exterior] = await Promise.all([loadPublicAtlas(4, keys), loadPublicAtlas(id, keys)]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(exterior.navigation!.node.id).toBe(id);
  get.mockResolvedValue({ ok: true, json: async () => ({ ...data, exteriors: undefined }) });
  await expect(loadPublicAtlas(id, keys)).rejects.toMatchObject({ response: { status: 404 } });
  expect((await loadPublicAtlas(4, keys)).map!.items).toEqual([]);
  await expect(loadPublicAtlas(-888, keys)).rejects.toThrow();
  expect(get.mock.calls.map(c => c[0])).toEqual(Array(3).fill('/api/v1/world/atlas?id=4'));
  expect(Number.isNaN(keys.from({ atlas: String(id) }))).toBe(true);
});

it('keeps private landmarks inert and uses the real artwork for a public mini-store', () => {
  const keys = new ExteriorAddresses();
  const id = keys.from({ atlas: '4', yard: '1,0' })!;
  const page = publicScreen({ ...data, exteriors: [{ x: 1, y: 0, yard: { bounds, items: [
    { x: 0, y: 0, kind: 'mini-storage' }, { x: 0, y: 1, kind: 'not-a-template' },
  ] } }] }, 4, keys, id);
  const [store, unknown] = page.map!.items;
  expect(objectArt(store)?.sheet).toBe('courtyard');
  expect(unknown.details.map_kind).toBeNull();
  expect(unknown.label).toBe('Закрытый объект');
  expect(page.map!.items.some(accessible)).toBe(false);
  expect(page.capabilities.world_write).toBe(false);
});
