import { ExteriorAddresses } from '@/entities/world/publicAtlasQuery';
import { exteriors } from './publicExteriors';
import config from '@/config/config';
import { nodeTypes, type WorldNode, type WorldScreen } from '@/entities/world/types';

type Card = Pick<WorldNode, 'id' | 'type' | 'label' | 'status' | 'coordinates' | 'map' | 'footprint' | 'presence_count'> & {
  map_kind: string | null; plot_kind: string | null; working: boolean;
};
interface Snapshot {
  exteriors?: unknown;
  terrain?: unknown;
  path: Card[];
  items: Card[];
  cells: { x: number; y: number; state: 'open' }[];
}

export function visualCard(row: Card, parent_id: number | null, rootId: number): WorldNode {
  if (!Number.isSafeInteger(row.id) || row.id < 1 || !nodeTypes.includes(row.type) || !row.map
    || !Number.isInteger(row.coordinates.x) || !Number.isInteger(row.coordinates.y)
    || !['active', 'planned', 'constructing'].includes(row.status)) throw new Error('invalid-public-object');
  return {
    id: row.id, root_id: rootId, parent_id, label: row.label, name: row.label, type: row.type, code: '',
    coordinates: row.coordinates, footprint: row.footprint, map: row.map, status: row.status,
    presence_count: row.presence_count, visibility: 'public', revision: 0, portable: false, owned_by_me: false,
    child_count: 0, descendant_count: 0, population_total: 0, actions: [],
    permissions: { manage: false, administer: false, storage: false },
    publicMap: true,
    details: { map_kind: row.map_kind, plot_kind: row.plot_kind, working: row.working === true },
  };
}

export function publicScreen(data: Snapshot, id: number | null, addresses = new ExteriorAddresses(), focus?: number): WorldScreen {
  const root = data.path[0];
  const base = {
    contract_version: 1, server_time: 0, world: null, navigation: null, map: null,
    capabilities: { schema_ready: true, contract_version: 1, world_read: true, world_write: false, storage_v2: false, economy_tick: false },
  };
  if (!root && id === null && !data.items.length && !data.cells.length) return base;
  if (!root || root.type !== 'WORLD' || data.path.at(-1)?.id !== (id ?? root.id)
    || data.items.length > 500 || data.cells.length > 2500) throw new Error('invalid-public-map');
  const card = (row: Card, parent: number | null) => visualCard(row, parent, root.id);
  const breadcrumbs = data.path.map((row, i) => card(row, data.path[i - 1]?.id ?? null));
  let node = breadcrumbs[breadcrumbs.length - 1];
  let items = data.items.map(row => card(row, node.id));
  let cells = data.cells.filter(c => c.state === 'open' && Number.isInteger(c.x) && Number.isInteger(c.y));
  const outdoor = exteriors(data.exteriors, node, cells, addresses, focus);
  items = [...items, ...outdoor.items];
  node.child_count = items.length;
  if (focus !== undefined) {
    if (!outdoor.yard) throw Object.assign(new Error('yard-unavailable'), { response: { status: 404 } });
    node = outdoor.yard;
    breadcrumbs.push(node);
    items = outdoor.children;
    cells = items.map(item => ({ ...item.coordinates, state: 'open' as const }));
  }
  const terrain = !outdoor.yard && typeof data.terrain === 'string' && /^[0-5]{25}$/.test(data.terrain)
    ? { version: 1 as const, tiles: data.terrain, survey: [] } : undefined;
  return {
    ...base,
    navigation: { node, breadcrumbs, parent_id: node.parent_id,
      siblings: { items: [], total: 0, pageSize: 20, currentPage: 1, pageCount: 0 } },
    map: { node_id: node.id, bounds: node.map, cells, items, terrain, can_expand: false },
  };
}

// No session interceptors, cookies or persistent cache, even when signed in.
async function snapshot(id: number | null): Promise<Snapshot> {
  const url = config.makeApiUrl('v1/world/atlas') + (id === null ? '' : '?id=' + id);
  const response = await fetch(url, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Object.assign(new Error('public-map'), { response: { status: response.status } });
  return response.json();
}

// A city and its public yards share one pending GET, never a persisted response.
const requests = new WeakMap<ExteriorAddresses, Map<number | null, Promise<Snapshot>>>();
export async function loadPublicAtlas(id: number | null, addresses = new ExteriorAddresses()) {
  return (await publicFrames(id, addresses)).page;
}

// Already drawn neighbouring yards are views of this very same city response.
// Do not issue another GET or keep the previous facade after a placement disappears.
export async function publicFrames(id: number | null, addresses: ExteriorAddresses, loaded?: Set<number>, checkPlacement = false): Promise<{ page: WorldScreen; related: Map<number, WorldScreen | null> }> {
  const yard = id === null ? undefined : addresses.yard(id);
  const parent = yard?.parent ?? id;
  if (parent !== null && (!Number.isSafeInteger(parent) || parent < 1)) throw new Error('invalid-public-map');
  let pending = requests.get(addresses);
  if (!pending) requests.set(addresses, pending = new Map());
  const current = pending.get(parent) ?? snapshot(parent);
  pending.set(parent, current);
  try {
    const data = await current;
    // Resolve a bookmarked yard from the former exterior-only API against
    // the current settlement before fetching the actual campsite.
    if (yard && data.path.at(-1)?.type === 'SETTLEMENT') {
      const matches = data.items.filter(n => n.type === 'PLOT' && n.plot_kind === 'campsite'
        && n.coordinates.x + ',' + n.coordinates.y === yard.point);
      if (matches.length === 1 && Number.isSafeInteger(matches[0].id) && matches[0].id > 0) {
        return publicFrames(matches[0].id, addresses, loaded, checkPlacement);
      }
    }
    const page = publicScreen(data, parent, addresses, yard ? id! : undefined);
    const related = new Map<number, WorldScreen | null>();
    // One city read on a live invalidation checks all real neighbour anchors.
    // Ordinary camera loads and the idle timer still read just their own map.
    const cityId = page.navigation?.parent_id;
    if (checkPlacement && cityId && loaded?.has(cityId) && !yard
      && data.path.at(-1)?.plot_kind === 'campsite' && data.path.at(-2)?.type === 'SETTLEMENT') {
      const city = await loadPublicAtlas(cityId, addresses);
      if (!city.map?.items.some(n => n.id === id)) {
        throw Object.assign(new Error('camp-unavailable'), { response: { status: 404 } });
      }
      related.set(cityId, city);
    }
    if (loaded && parent && data.path.at(-1)?.type === 'SETTLEMENT') {
      const city = yard ? publicScreen(data, parent, addresses) : page;
      const available = new Set(city.map?.items.map(item => item.id));
      for (const key of loaded) {
        if (key === id) continue;
        if (key === parent) related.set(key, city);
        else if (addresses.yard(key)?.parent === parent) {
          related.set(key, available.has(key) ? publicScreen(data, parent, addresses, key) : null);
        }
      }
    }
    return { page, related };
  } finally {
    if (pending.get(parent) === current) pending.delete(parent);
  }
}
