import type { WorldCommandResult } from '@/entities/world/types';

function requireChange(valid: unknown): asserts valid {
  if (!valid) throw new Error('invalid-world-response');
}

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Match a confirmed result to its command before releasing a pending request. */
export function checkCommandReceipt(path: string, input: Record<string, unknown>, row: Record<string, unknown>, result: WorldCommandResult) {
  const [, resource, target, action] = path.split('/');
  const id = Number(target), nodes = result.changed_node_ids, stores = result.changed_storage_ids;
  if (resource === 'nodes' && ['building-pause', 'building-resume', 'building-repair', 'repair-contract', 'demolish'].includes(action)) {
    requireChange(nodes.includes(id) && stores);
    if (action === 'demolish') requireChange(result.return_node_id && result.return_node_id !== id && nodes.includes(result.return_node_id));
  }
  if (resource === 'nodes' && action.startsWith('construction-')) {
    requireChange(nodes[0] === id && nodes.length === 2 && stores);
    if (action === 'construction-cancel') requireChange(result.return_node_id === nodes[1]);
    else requireChange(result.return_node_id == null);
  }
  if (resource === 'nodes' && (action === 'move' || action === 'archive')) {
    const card = result.node;
    requireChange(card && card.id === id && nodes.includes(id) && card.parent_id && nodes.includes(card.parent_id));
    if (action === 'move') requireChange(card.parent_id === input.parent_id);
    else requireChange(card.status === 'archived' && (result.return_node_id == null || result.return_node_id === card.parent_id));
  }
  if (resource === 'beds') {
    requireChange(nodes[0] === id && stores);
    if (action === 'dig') requireChange(nodes.length === 1 && stores.length === 0);
    else requireChange(positive(row.cycle_id) && nodes.length === 2 && stores.length === (action === 'cancel' ? 0 : 1));
  }
  if (resource === 'nodes' && action.startsWith('garden-')) {
    requireChange(nodes[0] === id);
    if (action === 'garden-publish') requireChange(positive(row.offer_id));
  }
  // More routes
}
