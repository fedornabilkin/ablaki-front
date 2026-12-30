import config from '@/config/config';
import { readApi } from '@/services/httpClient';
import { integer, record } from './world';

export interface GroundStack { itemId?: number; id: number; revision: number; name: string; quantity: number; slot?: number }
export interface GroundState { dump: boolean; next: number | null; items: GroundStack[]; backpack: GroundStack[] }

function stacks(value: unknown): GroundStack[] {
  if (!Array.isArray(value)) throw new Error('invalid-ground');
  return value.map(value => {
    const row = record(value);
    if (typeof row.name !== 'string') throw new Error('invalid-ground');
    return { ...(row.item_id == null ? {} : { itemId:integer(row.item_id, 1) }), id: integer(row.id, 1), name: row.name, slot: row.slot == null ? undefined : integer(row.slot, 1), revision: integer(row.revision, 1), quantity: integer(row.quantity, 1) };
  });
}
export async function groundState(node: number, signal: AbortSignal, after = 0): Promise<GroundState> {
  const row = record((await readApi(config.makeApiUrl(`v1/world/nodes/${integer(node, 1)}/ground`), { signal, params: after ? { after } : {} })).data);
  if (typeof row.dump !== 'boolean') throw new Error('invalid-ground');
  return { dump: row.dump, next: row.next_after == null ? null : integer(row.next_after, 1), items: stacks(row.items), backpack: stacks(row.backpack) };
}

// A preview is bound to the player's physical position, never to the atlas camera.
export async function discardPlace(signal: AbortSignal) {
  const row = record((await readApi(config.makeApiUrl('v1/world/ground'), { signal })).data);
  const at = record(row.position);
  if (typeof row.name !== 'string' || !row.name.trim()) throw new Error('invalid-ground');
  const items = stacks(row.backpack);
  return {
    node: integer(row.node_id, 1), name: row.name, items,
    location: { presence_revision: integer(row.presence_revision), position: {
      world_id: integer(at.world_id, 1), x_mm: integer(at.x_mm, Number.MIN_SAFE_INTEGER),
      y_mm: integer(at.y_mm, Number.MIN_SAFE_INTEGER),
    } },
  };
}
