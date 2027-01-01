import { describe, expect, it, vi } from 'vitest';
import { publicScreen, loadPublicAtlas } from '../src/services/api/publicAtlas';
import { accessible, zoomTarget } from '../src/entities/world/mapZoom';
import { markerDetails } from '../src/entities/world/mapScene';
import { atlasTile } from '../src/entities/world/campAtlas';

vi.mock('@/config/config', () => ({ default: { makeApiUrl: (path: string) => '/api/' + path } }));
const world = {
  id: 7, type: 'WORLD' as const, label: 'Мир', coordinates: { x: 0, y: 0 }, status: 'active',
  map: { width: 5, height: 5, x: -2, y: -2 }, footprint: null, map_kind: null, plot_kind: null,
  working: false, owner: { id: 91 }, permissions: { manage: true },
};
const snapshot = { path: [world], items: [{ ...world, id: 8, type: 'COUNTRY' as const, presence_count: 2 }], cells: [] };

describe('public atlas', () => {
  it('uses the same tile without commands or ownership', () => {
    const page = publicScreen(snapshot, null);
    expect(page.capabilities.world_write).toBe(false);
    const tile = atlasTile(page)!;
    expect(tile.node.owner).toBeUndefined();
    expect(tile.node.permissions.manage).toBe(false);
    expect(tile.map.items[0]).toMatchObject({ parent_id: 7, presence_count: 2, actions: [] });
    expect(() => publicScreen(snapshot, 8)).toThrow();
    expect(publicScreen({ path: [], items: [], cells: [] }, null).map).toBeNull();
  });
  it('never sends session credentials', async () => {
    const get = vi.fn().mockResolvedValue({ ok: true, json: async () => snapshot });
    vi.stubGlobal('fetch', get);
    try {
      await loadPublicAtlas(7);
      expect(get).toHaveBeenCalledWith('/api/v1/world/atlas?id=7', expect.objectContaining({ credentials: 'omit', cache: 'no-store' }));
    } finally { vi.unstubAllGlobals(); }
  });
});

it('shows physical beds and storage without forging unlock or inventory rights', () => {
  const data = { ...snapshot, terrain: '2'.repeat(25), items: [
    { ...world, type: 'BED' as const, id: 14 },
    { ...world, type: 'CHEST' as const, id: 15, coordinates: { x: 1, y: 0 } },
  ] };
  const { navigation, map } = publicScreen(data, null);
  expect(map?.terrain).toEqual({ version: 1, tiles: data.terrain, survey: [] });
  for (const node of map!.items) {
    expect(node.permissions).toEqual({ administer: false, storage: false, manage: false });
    expect(node.actions).toEqual([]);
    expect(node.details.unlocked).toBeUndefined();
    expect(markerDetails(node, navigation!.node, undefined, false).locked).toBe(false);
    expect(zoomTarget(navigation!.node, map!, 2, 1, node.coordinates)).toBe(node.id);
  }
  const playerBed = { ...map!.items[0], publicMap: undefined };
  expect(accessible(playerBed)).toBe(false);
  expect(markerDetails(playerBed, navigation!.node, undefined, false, true).locked).toBe(false);
  expect(markerDetails(playerBed, navigation!.node, undefined, false).locked).toBe(true);
});
