import { describe, expect, it, vi } from 'vitest';
import { publicScreen, loadPublicAtlas } from '../src/services/api/publicAtlas';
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
