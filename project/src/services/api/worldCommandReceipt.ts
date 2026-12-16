import type { WorldCommandResult } from '@/entities/world/types';

function requireChange(valid: unknown): asserts valid {
  if (!valid) throw new Error('invalid-world-response');
}

/** Match a confirmed result to its command before releasing a pending request. */
export function checkCommandReceipt(path: string, input: Record<string, unknown>, row: Record<string, unknown>, result: WorldCommandResult) {
  const [, resource, target, action] = path.split('/');
  const id = Number(target), nodes = result.changed_node_ids, stores = result.changed_storage_ids;
  if (resource === 'nodes' && ['building-pause', 'building-resume', 'building-repair', 'repair-contract', 'demolish'].includes(action)) {
    requireChange(nodes.includes(id) && stores);
    if (action === 'demolish') requireChange(result.return_node_id && result.return_node_id !== id && nodes.includes(result.return_node_id));
  }
  // More routes
}
