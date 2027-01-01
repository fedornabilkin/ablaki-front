import { announceInventoryChange } from '@/services/inventorySignals';
import { budgetSource } from '@/entities/world/budgetSource';
import { createRequestKey } from '@/services/requestKey';
import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue';
import { isAxiosError } from 'axios';
import { isWorldCommandPath, parseRevisions, sendWorldCommand, worldError } from '@/services/api/world';
import type { WorldCommandResult, WorldQuote } from '@/entities/world/types';
import { investmentAmount } from '@/entities/world/credits';
import { childPolicyInput, collectionLevel, financePolicyInput } from '@/services/api/worldEconomy';
import { orderDeliveryInput, orderPublicationInput } from '@/services/api/worldOrders';
import { premisesPublicationInput } from '@/services/api/worldPremises';
import { shelterInput, type ShelterAction } from '@/services/api/worldShelter';
import { gardenInput, type GardenAction } from '@/services/api/worldGarden';
import { harvestInput, type HarvestAction } from '@/services/api/worldHarvest';
import { equipmentExpansionInput } from '@/services/api/worldEquipmentExpansion';

interface PendingCommand { path: string; body: Record<string, unknown> & { request_key: string; quote_id?: string; expected_revisions?: Record<string, number> } }
type CommandGroup = 'budget' | 'actions' | 'all';

/** A retry resends the immutable snapshot, never a newly calculated price or key. */
export function useWorldCommand(session: Ref<number>, owner: Ref<number>,
  completed: (result: WorldCommandResult, path: string) => void, group: CommandGroup = 'all') {
  const busy = ref(false), error = ref(''), pending = shallowRef<PendingCommand | null>(null);
  let epoch = 0, disposed = false;
  const accepts = (path: string) => group === 'all' || group === (budgetSource(path) ? 'budget' : 'actions');
  // Retain the original slot, including payments left by older clients. A second
  // outstanding group may use the spare slot but never replace the first.
  function slots() {
    if (!owner.value) return [];
    const key = `ablaki.world.pending.${owner.value}`;
    return [key, key + '.other'].map(id => ({ id, command: decode(sessionStorage.getItem(id)) }));
  }
  function persist(value: PendingCommand, clear = false) {
    try {
      const entries = slots();
      const own = entries.find(({ command }) => command?.path === value.path && command.body.request_key === value.body.request_key);
      if (clear) {
        if (own) sessionStorage.removeItem(own.id);
      } else if (!own) {
        const empty = entries.find(entry => !entry.command);
        if (empty) sessionStorage.setItem(empty.id, JSON.stringify(value));
      }
    } catch { /* In-memory retry remains available. */ }
  }
  function restore() {
    try {
      pending.value = slots().find(({ command }) => command && accepts(command.path))?.command ?? null;
    } catch { /* Storage may be unavailable. */ }
  }
  function decode(raw: string | null): PendingCommand | undefined {
    try {
      if (!raw || raw.length > 32768) return;
      const value = JSON.parse(raw);
      if (!value || typeof value.path !== 'string' || !isWorldCommandPath(value.path)) return;
      const body = value.body;
      if (!body || typeof body !== 'object' || !/^[A-Za-z0-9_-]{16,80}$/.test(body.request_key)) return;
      const immediate = body.quote_id === undefined && body.expected_revisions === undefined;
      if (immediate) {
        if (!/^\/nodes\/[1-9]\d*\/(invest|budget-grant)$/.test(value.path) || !/^[1-9]\d*\.0000$/.test(body.amount)) return;
      } else if (typeof body.quote_id !== 'string' || !/^[a-f0-9]{32}$/.test(body.quote_id)) return;
      if (/^\/nodes\/[1-9]\d*\/invest$/.test(value.path)) {
        if (investmentAmount(body.amount) !== body.amount || typeof body.purpose !== 'string' || !body.purpose.trim() || body.purpose.length > 255) return;
      } else if (/^\/nodes\/[1-9]\d*\/housing-lodge$/.test(value.path)) {
        if (body.replace_current !== undefined && typeof body.replace_current !== 'boolean') return;
        if (Object.keys(body).some(key => !['request_key', 'quote_id', 'expected_revisions', 'replace_current'].includes(key))) return;
      } else if (/^\/nodes\/[1-9]\d*\/(collect|supplies-starter|supplies-gather|housing-leave|construction-pause|construction-resume|construction-cancel|building-pause|building-resume|building-repair|demolish)$/.test(value.path)) {
        if (Object.keys(body).some(key => !['request_key', 'quote_id', 'expected_revisions'].includes(key))) return;
      } else if (/^\/nodes\/[1-9]\d*\/budget-grant$/.test(value.path)) {
        if (!Number.isSafeInteger(body.destination_node_id) || body.destination_node_id < 1 || body.destination_node_id > 2147483647 || investmentAmount(body.amount) !== body.amount || typeof body.purpose !== 'string' || !body.purpose.trim() || body.purpose.length > 255) return;
      } else if (/^\/nodes\/[1-9]\d*\/budget-collect$/.test(value.path)) {
        collectionLevel(body.level);
        if (Object.keys(body).some(key => !['level', 'request_key', 'quote_id', 'expected_revisions'].includes(key))) return;
      } else if (/^\/nodes\/[1-9]\d*\/pay$/.test(value.path)) {
        if (!Number.isSafeInteger(body.obligation_id) || body.obligation_id < 1 || body.obligation_id > 2147483647) return;
      } else if (/^\/nodes\/[1-9]\d*\/finance-policy$/.test(value.path)) {
        if (body.scope === 'children') childPolicyInput(body);
        else financePolicyInput(body);
      } else if (/^\/nodes\/[1-9]\d*\/order-publish$/.test(value.path)) {
        orderPublicationInput(body);
      } else if (/^\/nodes\/[1-9]\d*\/order-deliver$/.test(value.path)) {
        orderDeliveryInput(body);
      } else if (/^\/nodes\/[1-9]\d*\/order-cancel$/.test(value.path)) {
        if (!Number.isSafeInteger(body.order_id) || body.order_id < 1 || body.order_id > 2147483647) return;
      } else if (/^\/nodes\/[1-9]\d*\/premises-publish$/.test(value.path)) {
        premisesPublicationInput(body);
      } else if (/^\/nodes\/[1-9]\d*\/(premises-(buy|withdraw)|repair-contract)$/.test(value.path)) {
        if (!Number.isSafeInteger(body.offer_id) || body.offer_id < 1 || body.offer_id > 2147483647) return;
      } else if (/^\/nodes\/[1-9]\d*\/shelter-(claim|deploy|fold|lodge|leave|repair)$/.test(value.path)) {
        shelterInput(value.path.substring(value.path.lastIndexOf('shelter-') + 8) as ShelterAction, body);
      } else if (/^\/nodes\/[1-9]\d*\/garden-(publish|withdraw|buy|expand)$/.test(value.path)) {
        gardenInput(value.path.substring(value.path.lastIndexOf('garden-') + 7) as GardenAction, body);
      } else if (/^\/nodes\/[1-9]\d*\/harvest-(price|buy|withdraw)$/.test(value.path)) {
        harvestInput(value.path.substring(value.path.lastIndexOf('harvest-') + 8) as HarvestAction, body);
      } else if (/^\/beds\/[1-9]\d*\/(dig|sow|water|mulch|harvest|cancel)$/.test(value.path)) {
        if (value.path.endsWith('/sow') && (!Number.isSafeInteger(body.crop_revision_id) || body.crop_revision_id < 1)) return;
      } else if (/^\/nodes\/[1-9]\d*\/equipment-expand$/.test(value.path)) {
        equipmentExpansionInput(body);
      } else if (/^\/nodes\/[1-9]\d*\/warehouse-expand$/.test(value.path)) {
        if (body.top_up !== undefined && typeof body.top_up !== 'boolean') return;
        if (Object.keys(body).some(key => !['request_key', 'quote_id', 'expected_revisions', 'top_up'].includes(key))) return;
      } else if (/^\/professions\/[1-9]\d*\/(enroll|level-up)$/.test(value.path)) {
        if (Object.keys(body).some(key => !['request_key', 'quote_id', 'expected_revisions'].includes(key))) return;
      } else if (/^\/nodes\/[1-9]\d*\/map-(explore|buy)$/.test(value.path)) {
        if (body.path !== undefined && (!Array.isArray(body.path) || !body.path.length || body.path.length > 2 ||
          body.path.some((p, i) => !p || !Number.isSafeInteger(p.x) || !Number.isSafeInteger(p.y) ||
            Math.max(Math.abs(p.x), Math.abs(p.y)) > (i ? 2 : 1000000)))) return;
        const cells = body.cells ?? [{ x: body.x, y: body.y }];
        if (!Array.isArray(cells) || cells.length < 1 || cells.length > 100 || cells.some(c => !c || !Number.isSafeInteger(c.x) || !Number.isSafeInteger(c.y) || Math.abs(c.x) > 1000000 || Math.abs(c.y) > 1000000) || new Set(cells.map(c => `${c.x}:${c.y}`)).size !== cells.length || typeof body.top_up !== 'boolean' || (body.use_elixir !== undefined && typeof body.use_elixir !== 'boolean')) return;
      } else if (/^\/economy\/storage\/[1-9]\d*\/expand$/.test(value.path)) {
        if (typeof body.code !== 'string' || !/^[a-z][a-z0-9-]{0,79}$/.test(body.code) || Object.keys(body).some(key => !['code', 'request_key', 'quote_id', 'expected_revisions'].includes(key))) return;
      } else if (value.path === '/workspace/craft') {
        if (body.use_object_budget !== undefined && typeof body.use_object_budget !== 'boolean') return;
        const validId = (id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && id <= 2147483647;
        if (['node_id', 'recipe_id', 'quantity', 'output_storage_id'].some(key => !validId(body[key])) || body.quantity > 100) return;
        for (const [field, max] of [['source_storage_ids', 20], ['equipment_instance_ids', 100]] as const) {
          const ids = body[field];
          if (!Array.isArray(ids) || ids.length > max || ids.some(id => !validId(id)) || new Set(ids).size !== ids.length) return;
        }
        if (!body.source_storage_ids.length) return;
      } else if (value.path === '/storage/recover') {
        if (!Number.isSafeInteger(body.inventory_id) || body.inventory_id < 1 || body.inventory_id > 2147483647) return;
      } else if (value.path === '/storage/tool-repair') {
        const ids = ['node_id', 'instance_id'];
        if (ids.some(key => !Number.isSafeInteger(body[key]) || body[key] < 1 || body[key] > 2147483647)
          || Object.keys(body).some(k => ![...ids, 'request_key', 'quote_id', 'expected_revisions'].includes(k))) return;
      } else if (value.path === '/storage/chest-repair') {
        if (['storage_id', 'container_inventory_id'].some(key => !Number.isSafeInteger(body[key]) || body[key] < 1 || body[key] > 2147483647)) return;
      } else if (value.path === '/storage/transfer' && body.mode !== undefined) {
        if (body.mode !== 'stack' && body.mode !== 'all') return;
        const ids = ['source_storage_id', 'destination_storage_id'];
        if (body.mode === 'stack') ids.push('inventory_id');
        if (ids.some(key => !Number.isSafeInteger(body[key]) || body[key] < 1 || body[key] > 2147483647)
          || body.source_storage_id === body.destination_storage_id
          || Object.keys(body).some(k => ![...ids, 'mode', 'request_key', 'quote_id', 'expected_revisions'].includes(k))) return;
      } else if (value.path === '/storage/transfer') {
        if (['inventory_id', 'source_storage_id', 'destination_storage_id', 'position', 'quantity'].some(key => !Number.isSafeInteger(body[key]) || body[key] < 1 || body[key] > 2147483647)) return;
        if (body.quantity > 10000 || (body.instance_id !== null && (!Number.isSafeInteger(body.instance_id) || body.instance_id < 1))) return;
      } else if (value.path === '/onboarding/join') {
        if (!Number.isSafeInteger(body.settlement_id) || body.settlement_id < 1) return;
      } else if (typeof body.reason !== 'string' || body.reason.length > 255 || body.reason.trim() === '') return;
      if (value.path.endsWith('/move') && (!Number.isSafeInteger(body.parent_id) || body.parent_id < 1)) return;
      if (!immediate) body.expected_revisions = parseRevisions(body.expected_revisions);
      return { path: value.path, body };
    } catch { /* Untrusted local storage cannot become an unchecked command. */ }
  }
  async function send(command: PendingCommand) {
    if (busy.value || disposed || !accepts(command.path)) return;
    // Another still-mounted view may have submitted since this one opened.
    if (!pending.value) {
      restore();
      if (pending.value) return;
    }
    const verifyingBudget = pending.value === command && !!budgetSource(command.path);
    const current = ++epoch; busy.value = true; error.value = ''; pending.value = command; persist(command);
    try {
      const result = await sendWorldCommand(command.path, command.body);
      if (disposed || current !== epoch) return;
      if (result.request_key !== command.body.request_key) throw new Error('mismatched-command-result');
      pending.value = null;
      persist(command, true);
      if (group === 'all') restore();
      if (result.changed_storage_ids?.length || result.packed) announceInventoryChange();
      completed(result, command.path);
      return result;
    } catch (cause) {
      if (disposed || current !== epoch) return;
      error.value = worldError(cause);
      if (isAxiosError(cause) && cause.response) {
        const status = cause.response.status;
        // A denial during reconciliation cannot disprove an earlier debit.
        if (status < 500 && ![408, 425, 429].includes(status) && !(verifyingBudget && [401, 403, 404].includes(status))) {
          pending.value = null;
          persist(command, true);
          if (group === 'all') restore();
        }
      }
      if (pending.value === command && command.path === '/storage/transfer') announceInventoryChange();
    } finally { if (!disposed && current === epoch) busy.value = false; }
  }
  function submit(path: string, payload: Record<string, unknown>, quote: WorldQuote) {
    if (busy.value || pending.value) return Promise.resolve();
    const request_key = createRequestKey();
    const command = JSON.parse(JSON.stringify({ path, body: { ...payload, quote_id: quote.quote_id, expected_revisions: quote.expected_revisions, request_key } })) as PendingCommand;
    return send(command);
  }
  function submitTransfer(node: number, payload: { amount: string; purpose: string; destination_node_id?: number }) {
    if (busy.value || pending.value) return Promise.resolve();
    const action = payload.destination_node_id === undefined ? 'invest' : 'budget-grant';
    return send({ path: `/nodes/${node}/${action}`, body: { ...payload, request_key: createRequestKey() } });
  }
  const retry = () => pending.value ? send(pending.value) : Promise.resolve();
  watch([session, owner], () => { epoch++; busy.value = false; error.value = ''; pending.value = null; restore(); }, { immediate: true, flush: 'sync' });
  onScopeDispose(() => { disposed = true; epoch++; });
  return { busy, error, pending, submit, submitTransfer, retry };
}
export type WorldCommandRunner = ReturnType<typeof useWorldCommand>;
