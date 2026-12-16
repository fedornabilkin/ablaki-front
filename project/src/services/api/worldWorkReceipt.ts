// Legacy replies can predate both fields. If present, the receipt must match the target.
export function checkWorkReceipt(row: Record<string, unknown>, changedNode?: number) {
  const operation = row.operation_id, changed = row.changed_node_ids;
  if (operation !== undefined && (typeof operation !== 'string' || !/^[a-f0-9]{32}$/.test(operation))) {
    throw new Error('invalid-world-response');
  }
  if (changed !== undefined && (!Array.isArray(changed) || !changed.every(id => Number.isSafeInteger(id) && id > 0)
    || (changedNode !== undefined && !changed.includes(changedNode)))) {
    throw new Error('invalid-world-response');
  }
}
