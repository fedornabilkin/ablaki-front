import { isAxiosError } from 'axios';
import { createRequestKey } from '@/services/requestKey';
import { apiClient, readApi } from '@/services/httpClient';
import config from '@/config/config';
import { integer, record } from './world';

interface Position { world_id: number; x: number; y: number }
export interface WalkCell { yard: number; x: number; y: number }
interface Journey { cell?: WalkCell; target_node_id: number; target_node_name?: string; from: Position; to: Position; started_at: number; arrives_at: number }
export interface CharacterLocation { cell?: WalkCell; map_path?: number[]; node_id: number | null; node_name?: string; revision: number; position?: Position | null; journey?: Journey | null; speed_m_s?: number }
export interface Destination {
  cell?: WalkCell;
  node_id: number; position: Position; distance_m: number; duration_seconds: number; speed_m_s: number;
  blocked?: 'WALK_UNEXPLORED';
  passage_blocked?: true;
  via?: { node_id: number; name: string; distance_m: number; duration_seconds: number };
}
const url = (node: number) => config.makeApiUrl(`v1/world/nodes/${integer(node, 1)}/presence`);
function point(value: unknown): Position {
  const p = record(value);
  return { world_id: integer(p.world_id, 1), x: integer(p.x_mm, -Number.MAX_SAFE_INTEGER) / 1000, y: integer(p.y_mm, -Number.MAX_SAFE_INTEGER) / 1000 };
}
function walkCell(value: unknown): WalkCell {
  const c = record(value);
  return { yard: integer(c.yard, 1), x: integer(c.x, -1000000, 1000000), y: integer(c.y, -1000000, 1000000) };
}
function location(value: unknown): CharacterLocation {
  const row = record(value);
  const current: CharacterLocation = { node_id: row.node_id === null ? null : integer(row.node_id, 1), revision: integer(row.revision) };
  if (row.cell !== undefined) current.cell = walkCell(row.cell);
  if (typeof row.node_name === 'string') current.node_name = row.node_name;
  if (row.map_path !== undefined) {
    const path = row.map_path;
    current.map_path = Array.isArray(path) && path.length <= 64 && path.at(-1) === current.node_id
      && path.every(id => Number.isSafeInteger(id) && id > 0) && new Set(path).size === path.length ? path : [];
  }
  if (row.position !== undefined) {
    current.position = row.position === null ? null : point(row.position);
    current.speed_m_s = integer(row.speed_mm_s, 1) / 1000;
    if (row.journey != null) {
      const j = record(row.journey);
      const start = integer(j.started_at);
      current.journey = { target_node_id: integer(j.target_node_id, 1), from: point(j.from), to: point(j.to), started_at: start, arrives_at: integer(j.arrives_at, start + 1) };
      if (j.cell !== undefined) current.journey.cell = walkCell(j.cell);
      if (typeof j.target_node_name === 'string') current.journey.target_node_name = j.target_node_name;
      if (current.node_id !== null || !current.position || current.position.world_id !== current.journey.from.world_id || current.position.world_id !== current.journey.to.world_id) throw new Error('invalid-presence-response');
    }
  }
  return current;
}
export async function loadPresence(node: number, signal?: AbortSignal, cell?: WalkCell) {
  const params = cell ? { view: 'cell', x: cell.x, y: cell.y } : undefined;
  return parsePresence((await readApi(url(node), { signal, ...(params && { params }) })).data);
}
export async function loadPresenceUsers(node: number, page: number, q: string) {
  const params = { view: 'users', envelope: 1, page: integer(page, 1, 1000000), q };
  const data = record((await readApi(url(node), { params })).data);
  const meta = record(data._meta);
  const total = integer(meta.totalCount), pageSize = integer(meta.perPage, 20, 20);
  const pageCount = integer(meta.pageCount), currentPage = integer(meta.currentPage, 1, Math.max(1, pageCount));
  if (data.node_id !== node || !Array.isArray(data.items) || data.items.length > Math.min(total, pageSize)
    || pageCount !== Math.ceil(total / pageSize)) throw new Error('invalid-presence-users');
  const items = data.items.map(value => {
    const user = record(value);
    if (typeof user.username !== 'string' || !user.username.trim() || user.username.length > 255) throw new Error('invalid-presence-user');
    return { id: integer(user.id, 1), username: user.username };
  });
  if (new Set(items.map(user => user.id)).size !== items.length) throw new Error('invalid-presence-users');
  return { items, total, pageSize, pageCount, currentPage };
}
export function parsePresence(data: unknown) {
  const row = record(data);
  if (typeof row.enabled !== 'boolean' || !Array.isArray(row.items)) throw new Error('invalid-presence-response');
  const counts: Record<number, number> = {};
  for (const value of row.items) { const item = record(value); counts[integer(item.node_id, 1)] = integer(item.count); }
  let destination: Destination | null = null;
  if (row.destination != null) {
    const d = record(row.destination);
    if (d.blocked != null && d.blocked !== 'WALK_UNEXPLORED') throw new Error('invalid-presence-response');
    destination = { ...(d.blocked === 'WALK_UNEXPLORED' ? { blocked: d.blocked, ...(d.passage_blocked === true ? { passage_blocked: true as const } : {}) } : {}), node_id: integer(d.node_id, 1), position: point(d.position), distance_m: integer(d.distance_mm) / 1000,
      duration_seconds: integer(d.duration_seconds), speed_m_s: integer(d.speed_mm_s, 1) / 1000 };
    if (d.cell !== undefined) destination.cell = walkCell(d.cell);
    if (destination.blocked && !destination.passage_blocked && d.via != null) {
      const via = record(d.via);
      if (typeof via.name !== 'string' || !via.name.trim() || via.node_id === destination.node_id) throw new Error('invalid-presence-response');
      destination.via = { node_id: integer(via.node_id, 1), name: via.name, distance_m: integer(via.distance_mm) / 1000,
        duration_seconds: integer(via.duration_seconds, 1) };
    }
  }
  return { enabled: row.enabled, groundEnabled: row.ground_enabled === true, current: location(row.current), counts, destination, serverTime: row.server_time == null ? undefined : integer(row.server_time) };
}
function visitReceipt(data: unknown, node: number, revision: number, heartbeat: boolean) {
  const row = record(data);
  const current = location(row.current);
  const target = current.journey?.target_node_id ?? current.cell?.yard ?? current.node_id;
  // A heartbeat can initialise a character. Choosing the current route keeps its revision.
  const unchanged = revision > 0 && current.revision === revision;
  const advanced = (!heartbeat || revision === 0) && current.revision === revision + 1;
  if (target !== node || (!unchanged && !advanced)) throw new Error('invalid-presence-response');
  // Older servers only returned current. Check the complete receipt when present.
  if (row.operation_id !== undefined || row.changed_node_ids !== undefined) {
    const changed = row.changed_node_ids;
    if (typeof row.operation_id !== 'string' || !/^[a-f0-9]{32}$/.test(row.operation_id)
      || !Array.isArray(changed) || !changed.includes(node) || !changed.every(id => Number.isSafeInteger(id) && id > 0)) {
      throw new Error('invalid-presence-response');
    }
  }
  return current;
}

export async function visitNode(node: number, revision: number, heartbeat: boolean, signal?: AbortSignal, cell?: WalkCell) {
  const path = url(node);
  if (cell && (cell.yard !== node || heartbeat)) throw new Error('invalid-walk-target');
  const action = cell ? { cell: { x: cell.x, y: cell.y } } : { heartbeat };
  const body = { revision, ...action, request_key: createRequestKey() };
  const send = () => apiClient.post(path, body, { signal });
  const response = await send().catch(error => {
    // Only replay an unacknowledged departure, once, in the same live session.
    if (heartbeat || signal?.aborted || !isAxiosError(error) || error.response
      || !['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error.code ?? '')) throw error;
    return send();
  });
  const result = visitReceipt(response.data, node, revision, heartbeat);
  const at = result.journey?.cell ?? result.cell;
  if (cell && (at?.yard !== node || at.x !== cell.x || at.y !== cell.y)) throw new Error('invalid-cell-receipt');
  return result;
}
