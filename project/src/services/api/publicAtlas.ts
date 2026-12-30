import config from '@/config/config';
import { nodeTypes, type WorldNode, type WorldScreen } from '@/entities/world/types';

type Card = Pick<WorldNode, 'id' | 'type' | 'label' | 'status' | 'coordinates' | 'map' | 'footprint' | 'presence_count'> & {
  map_kind: string | null; plot_kind: string | null; working: boolean;
};
interface Snapshot {
  path: Card[];
  items: Card[];
  cells: { x: number; y: number; state: 'open' }[];
}

export function publicScreen(data: Snapshot, id: number | null): WorldScreen {
  const root = data.path[0];
  const base = {
    contract_version: 1, server_time: 0, world: null, navigation: null, map: null,
    capabilities: { schema_ready: true, contract_version: 1, world_read: true, world_write: false, storage_v2: false, economy_tick: false },
  };
  if (!root && id === null && !data.items.length && !data.cells.length) return base;
  if (!root || root.type !== 'WORLD' || data.path.at(-1)?.id !== (id ?? root.id)
    || data.items.length > 500 || data.cells.length > 2500) throw new Error('invalid-public-map');
  function card(row: Card, parent_id: number | null): WorldNode {
    if (!Number.isSafeInteger(row.id) || row.id < 1 || !nodeTypes.includes(row.type) || !row.map
      || !Number.isInteger(row.coordinates.x) || !Number.isInteger(row.coordinates.y)
      || !['active', 'planned', 'constructing'].includes(row.status)) throw new Error('invalid-public-object');
    return {
      id: row.id, root_id: root.id, parent_id, label: row.label, name: row.label, type: row.type, code: '',
      coordinates: row.coordinates, footprint: row.footprint, map: row.map, status: row.status,
      presence_count: row.presence_count, visibility: 'public', revision: 0, portable: false, owned_by_me: false,
      child_count: 0, descendant_count: 0, population_total: 0, actions: [],
      permissions: { manage: false, administer: false, storage: false },
      details: { map_kind: row.map_kind, plot_kind: row.plot_kind, working: row.working === true },
    };
  }
  const breadcrumbs = data.path.map((row, i) => card(row, data.path[i - 1]?.id ?? null));
  const node = breadcrumbs[breadcrumbs.length - 1];
  const items = data.items.map(row => card(row, node.id));
  node.child_count = items.length;
  const cells = data.cells.filter(c => c.state === 'open' && Number.isInteger(c.x) && Number.isInteger(c.y));
  return {
    ...base,
    navigation: { node, breadcrumbs, parent_id: node.parent_id,
      siblings: { items: [], total: 0, pageSize: 20, currentPage: 1, pageCount: 0 } },
    map: { node_id: node.id, bounds: node.map, cells, items, can_expand: false },
  };
}

// No session interceptors, cookies or persistent cache, even when signed in.
export async function loadPublicAtlas(id: number | null) {
  const url = config.makeApiUrl('v1/world/atlas') + (id === null ? '' : '?id=' + id);
  const response = await fetch(url, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Object.assign(new Error('public-map'), { response: { status: response.status } });
  return publicScreen(await response.json(), id);
}
