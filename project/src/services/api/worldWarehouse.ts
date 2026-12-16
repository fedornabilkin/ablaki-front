import { apiClient, readApi } from '@/services/httpClient';
import config from '@/config/config';
import { creditAmount } from '@/entities/world/credits';
import { integer, parseWorldQuote, record } from './world';

const url = (node: number, suffix = '') => config.makeApiUrl(`v1/world/nodes/${integer(node, 1)}/warehouse${suffix}`);

export async function loadWarehouse(node: number) {
  const row = record((await readApi(url(node))).data);
  if (row.node_id !== node || typeof row.writable !== 'boolean') throw new Error('invalid-warehouse-response');
  return {
    node_id: node, storage_id: row.storage_id === undefined ? undefined : integer(row.storage_id, 1),
    finance_node_id: integer(row.finance_node_id, 1), capacity: integer(row.capacity, 1),
    used: integer(row.used), limit: integer(row.limit, 1), writable: row.writable,
    next_price: row.next_price === null ? null : creditAmount(row.next_price),
  };
}
export type WarehouseState = Awaited<ReturnType<typeof loadWarehouse>>;

export async function previewWarehouseExpansion(state: WarehouseState, input: { top_up: boolean }) {
  const quote = parseWorldQuote((await apiClient.post(url(state.node_id, '-expand-preview'), input)).data);
  const terms = quote.terms;
  if (terms.node_id !== state.node_id || terms.finance_node_id !== state.finance_node_id
    || (state.storage_id !== undefined && terms.storage_id !== state.storage_id)
    || terms.capacity_after !== state.capacity + 1 || terms.price !== state.next_price) return null;
  return quote;
}
