import { buildingFact } from '@/entities/world/activityRegistry';
import config from '@/config/config';
import { readApi, streamApi } from '@/services/httpClient';
import { integer, record } from './world';
import { investmentAmount } from '@/entities/world/credits';

export type ActivityScope = 'object' | 'world' | 'personal' | 'chronicle';
export interface Activity {
  id: string; cursor: number; version: 1; type: string; server_time: number;
  node_id?: number; map_node_id?: number; world_id?: number; node_name?: string; rank?: number;
  display_mode?: 'ranked' | 'force' | 'local' | 'mute';
  actor?: { id: number; name: string } | null;
  action?: string;
  items?: { code: string; name: string; quantity: number }[];
  resource?: { code: string; name: string };
  labor_budget?: string;
  unit_price?: string;
  meal_code?: 'breakfast' | 'lunch' | 'dinner';
  starts_at?: number;
  ends_at?: number;
  notification_id?: number; unread_count?: number;
}
export interface ActivityPage { mapChange?: { map: number; revision: number }; items: Activity[]; spotlight?: Activity | null; cursor: number; next_cursor: string | null; reset: boolean; stream_enabled: boolean }
const text = (value: unknown, max = 255): string => {
  if (typeof value !== 'string' || value.length > max) throw new Error('invalid-activity');
  return value;
};
export function parseActivity(value: unknown): Activity {
  const r = record(value);
  if (r.version !== 1) throw new Error('invalid-activity-version');
  const base = { id: text(r.id, 100), cursor: integer(r.cursor, 1), version: 1 as const, type: text(r.type), server_time: integer(r.server_time) };
  if (!base.type || !base.id) throw new Error('invalid-activity');
  if (r.type === 'notification.created') return { ...base, notification_id: integer(r.notification_id, 1), unread_count: integer(r.unread_count) };
  // A new fact in a v1 page must not hide its known neighbours or expose unknown fields.
  if (!buildingFact(base) && !['world.source.completed', 'world.mining.completed', 'world.crop.dig', 'world.crop.sow', 'world.crop.harvested',
    'world.build.hiring', 'world.repair.hiring', 'world.mine.stock-arrived', 'world.sale.listed', 'world.canteen.serving',
    'world.market.opened', 'world.market.restocked', 'world.market.bought', 'world.market.sold',
    'world.dump.scavenged', 'world.item.found', 'world.item.left', 'world.item.lost',
    'world.character.arrived', 'world.character.departed', 'world.character.activity', 'world.supply.gathered'].includes(base.type)) return base;
  if (!Array.isArray(r.items) || r.items.length > 100) throw new Error('invalid-activity');
  const actor = r.actor === null ? null : record(r.actor);
  // A plain public story carries the world ID for older readers only.
  // Its public location is absent even when this compatibility ID is set.
  const node_id = r.map_node_id === null ? undefined : integer(r.node_id, 1);
  const event: Activity = { ...base, node_id, world_id: integer(r.world_id, 1), node_name: text(r.node_name),
    rank: r.rank === undefined ? undefined : integer(r.rank, 1, 4),
    actor: actor ? { id: integer(actor.id, 1), name: text(actor.name) } : null,
    items: r.items.map(value => { const item = record(value); return { code: text(item.code), name: text(item.name), quantity: integer(item.quantity, 1) }; }) };
  if (node_id && r.map_node_id === node_id) event.map_node_id = node_id;
  if (r.display_mode === 'ranked' || r.display_mode === 'force' || r.display_mode === 'local' || r.display_mode === 'mute') {
    event.display_mode = r.display_mode;
  }
  if (base.type === 'world.build.hiring' || base.type === 'world.repair.hiring') event.labor_budget = investmentAmount(r.labor_budget);
  if (base.type === 'world.character.activity') event.action = text(r.action, 32);
  if (base.type === 'world.mine.stock-arrived' || base.type === 'world.sale.listed' || base.type === 'world.canteen.serving') {
    const resource = record(r.resource);
    event.resource = { code: text(resource.code), name: text(resource.name) };
  }
  if (base.type === 'world.sale.listed' || base.type === 'world.canteen.serving') event.unit_price = investmentAmount(r.unit_price);
  if (base.type === 'world.canteen.serving') {
    if (r.meal_code !== 'breakfast' && r.meal_code !== 'lunch' && r.meal_code !== 'dinner') throw new Error('invalid-activity');
    event.meal_code = r.meal_code;
    event.starts_at = integer(r.starts_at);
    event.ends_at = integer(r.ends_at, event.starts_at + 1);
  }
  return event;
}
export function parseActivityPage(value: unknown): ActivityPage {
  const r = record(value);
  if (!Array.isArray(r.items) || r.items.length > 30 || typeof r.reset !== 'boolean' || typeof r.stream_enabled !== 'boolean') throw new Error('invalid-activity');
  const cursor = integer(r.cursor);
  const signal = r.map_change == null ? null : record(r.map_change);
  const mapChange = signal?.version === 1
    ? { map: integer(signal.map_id, 1), revision: integer(signal.revision, 1, cursor) } : undefined;
  return { mapChange, items: r.items.map(parseActivity), spotlight: r.spotlight == null ? null : parseActivity(r.spotlight), cursor, next_cursor: r.next_cursor === null ? null : text(r.next_cursor, 33), reset: r.reset, stream_enabled: r.stream_enabled };
}
export async function activityHistory(scope: ActivityScope, node: number | null, signal: AbortSignal, cursor?: string, after?: number) {
  const isPublic = scope === 'chronicle';
  return parseActivityPage((await readApi(config.makeApiUrl(isPublic ? 'v1/world/atlas/chronicle' : 'v1/world/activity'),
    { signal, params: isPublic ? { cursor, after } : { scope, node_id: node ?? undefined, cursor, after } })).data);
}
/** Incremental SSE decoder: handles split UTF-8, CRLF, bounded frames and cancellation. */
export async function activityStream(scope: ActivityScope, node: number | null, after: number, signal: AbortSignal, receive: (event: string, page: ActivityPage | null) => void) {
  const query = new URLSearchParams({ scope, after: String(after) });
  if (node !== null) query.set('node_id', String(node));
  const response = await streamApi(`/world-events?${query}`, signal);
  if (!response.body) throw new Error('stream-unavailable');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = '';
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) throw new Error('stream-closed');
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      if (buffer.length > 262144) throw new Error('stream-too-large');
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
        const lines = frame.split('\n'), event = lines.find(line => line.startsWith('event:'))?.slice(6).trim() ?? 'message';
        const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data) continue;
        if (['revoked', 'disabled'].includes(event)) { receive(event, null); throw new Error('stream-disabled'); }
        if (['batch', 'reset'].includes(event)) receive(event, parseActivityPage(JSON.parse(data)));
      }
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
