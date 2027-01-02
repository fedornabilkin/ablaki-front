import { creditAmount, creditUnits, investmentAmount } from '@/entities/world/credits';
import { checkWorkReceipt } from './worldWorkReceipt';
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
  if (resource === 'nodes' && action.startsWith('harvest-')) {
    requireChange(nodes[0] === id && stores && stores.length === (action === 'harvest-price' ? 1 : 2));
    if (input.destination_storage_id != null) requireChange(stores[1] === input.destination_storage_id);
  }
  if (resource === 'nodes' && action === 'pay') requireChange(nodes[0] === id && nodes.length === 2);
  if (resource === 'nodes' && action.startsWith('order-')) {
    requireChange(nodes[0] === id && stores && stores.length === (action === 'order-deliver' ? 1 : 0));
  }
  if (resource === 'nodes' && action === 'invest') {
    requireChange(nodes[0] === id && result.amount === investmentAmount(input.amount) && result.wallet_after != null);
  }
  if (resource === 'nodes' && action.startsWith('premises-')) {
    requireChange(nodes.includes(id) && stores);
    if (action === 'premises-publish') requireChange(positive(row.offer_id));
    if (action === 'premises-buy') {
      requireChange(positive(row.building_id) && nodes.includes(row.building_id));
      if (row.room_id != null) requireChange(positive(row.room_id) && nodes.includes(row.room_id));
      else requireChange(positive(row.project_id));
    }
  }
  if (resource === 'nodes' && action.startsWith('housing-')) requireChange(nodes.includes(id) && stores?.length === 0);
  if (resource === 'nodes' && action.startsWith('shelter-')) {
    requireChange(nodes[0] === id && stores);
    if (action === 'shelter-repair') requireChange(stores.length > 0);
    if (action === 'shelter-claim') requireChange(stores.length === 1 && nodes.length === (input.direct_deploy ? 2 : 1));
    if (action === 'shelter-deploy' || action === 'shelter-fold') requireChange(nodes.length === 2 && stores.length === 2);
    if (action === 'shelter-lodge' || action === 'shelter-leave') requireChange(stores.length === 0);
  }
  if (path === '/storage/tool-repair') requireChange(positive(input.node_id) && nodes.includes(input.node_id) && stores?.length === 1 && positive(row.restored) && row.restored_instance_id === input.instance_id);
  if (path === '/storage/chest-repair') requireChange(stores && stores[0] === input.storage_id);
  if (path === '/storage/recover') requireChange(stores?.length === 2 && stores[1] === row.recovery_storage_id);
  if (path === '/storage/transfer') {
    requireChange(stores && stores[0] === input.source_storage_id && stores.at(-1) === input.destination_storage_id);
    if (input.mode === 'stack' || input.mode === 'all') {
      requireChange(row.mode === input.mode && stores.length === 2 && stores[0] !== stores[1] && nodes.length === 1
        && positive(row.quantity) && (row.remaining_quantity === 0 || positive(row.remaining_quantity)));
      result.packed = { quantity: row.quantity, remaining: row.remaining_quantity };
      return;
    }
    requireChange(row.quantity === input.quantity && positive(row.inventory_id) && Array.isArray(row.instance_ids));
    if (input.instance_id != null) requireChange(row.instance_ids.includes(input.instance_id));
  }
  if (path === '/workspace/craft') {
    requireChange(nodes[0] === input.node_id && result.craft_result && stores && positive(input.output_storage_id)
      && stores.includes(input.output_storage_id));
    const output = fields(fields(row.craft_result).output);
    requireChange(output.storage_id == null || output.storage_id === input.output_storage_id);
  }
  if (resource === 'economy' && target === 'storage') {
    requireChange(stores?.length === 1 && stores[0] === Number(action) && positive(row.capacity_after));
    creditAmount(row.paid_cr);
  }
  if (resource === 'nodes' && (action === 'equipment-expand' || action === 'warehouse-expand')) {
    requireChange(nodes[0] === id && stores?.length === 1);
    if (action === 'warehouse-expand') requireChange(result.amount != null);
  }
  if (resource === 'professions') requireChange(row.profession_id === id);
  if (path === '/onboarding/join') {
    const joined = fields(row.onboarding), site = result.node;
    requireChange(joined.joined === true && site && site.id === joined.starter_site_id && site.parent_id != null && site.parent_id === input.settlement_id
      && nodes.includes(site.id) && nodes.includes(site.parent_id));
  }
  if (resource === 'nodes' && action.startsWith('supplies-')) requireChange(nodes[0] === id && stores?.length === 1);
  if (resource === 'nodes' && (action === 'map-explore' || action === 'map-buy')) {
    requireChange(nodes[0] === id && result.amount != null);
    const coords = (cell: Fields) => {
      requireChange(Number.isSafeInteger(cell.x) && Number.isSafeInteger(cell.y));
      return String(cell.x) + ':' + String(cell.y);
    };
    if (input.path !== undefined || row.path !== undefined) {
      const path = input.path, actual = row.path;
      requireChange(Array.isArray(path) && Array.isArray(actual) && path.length === actual.length &&
        path.every((p, i) => coords(fields(p)) === coords(fields(actual[i]))));
    }
    const selected = Array.isArray(input.cells) ? input.cells : [input];
    const pending = new Set(selected.map(cell => coords(fields(cell))));
    if (row.auto_open === true) requireChange(action === 'map-explore' && !input.path && row.amount === '0.0000');
    const state = action === 'map-buy' || row.auto_open === true ? 'open' : 'discovered';
    const cells = row.cells ?? [row.cell];
    requireChange(Array.isArray(cells) && cells.length === selected.length);
    for (const cell of cells) requireChange(fields(cell).state === state && pending.delete(coords(cell)));
    requireChange(!pending.size && fields(row.cell).state === state && coords(fields(row.cell)) === coords(cells[0]));
  }
  if (resource === 'nodes' && (action === 'collect' || action === 'finance-policy')) {
    requireChange(nodes.length === 1 && nodes[0] === id);
  }
}

type Fields = Record<string, unknown>;
function fields(value: unknown): Fields {
  requireChange(value && typeof value === 'object' && !Array.isArray(value));
  return value as Fields;
}

export function checkDirectReceipt(path: string, input: Fields, row: Fields) {
  const [resource, target, action] = path.split('/');
  const id = Number(target);
  if (resource === 'nodes' && action === 'estate') {
    requireChange(row.estate_action === input.action && !!row.operation_id && !!row.changed_node_ids);
    if (input.action === 'improve') requireChange(row.choice === input.choice && positive(row.facility_id) &&
      Array.isArray(row.changed_node_ids) && row.changed_node_ids.includes(row.facility_id) && creditAmount(row.price) === row.price);
    if (input.action === 'part') requireChange(positive(row.build_id) && positive(row.number) && row.number <= 6 && creditAmount(row.price) === row.price);
    checkWorkReceipt(row, id);
    return;
  }
  if (path === 'economy/buy-elixir') {
    requireChange(positive(input.node_id) && row.quantity === 1 && row.paid_cr === creditAmount(input.unit_price));
    checkWorkReceipt(row, input.node_id);
  }
  if (path === 'economy/food') {
    checkWorkReceipt(row, positive(input.kitchen_node_id) ? input.kitchen_node_id : undefined);
    if (input.code === 'dry-carrot') {
      requireChange(typeof row.operation_id === 'string' && row.token === input.token && row.pantry_action === input.action
        && positive(input.kitchen_node_id) && Array.isArray(row.changed_node_ids));
      if (input.action === 'finish') {
        requireChange(row.intent === 'dry' ? row.quantity === 4 && investmentAmount(row.cost_cr) && Array.isArray(row.changed_storage_ids)
          : row.intent === 'buy' && row.quantity === 1 && investmentAmount(row.paid_cr));
      } else if (input.action === 'carry') {
        requireChange(Array.isArray(row.changed_storage_ids) && row.changed_storage_ids.length === 1
          && positive(row.changed_storage_ids[0]) && row.paid_cr == null && row.quantity == null);
      } else if (input.action === 'deliver' || input.action === 'serve') {
        requireChange(!!investmentAmount(row.paid_cr) && (input.action === 'deliver'
          ? row.quantity === 2 && Array.isArray(row.changed_storage_ids) && row.changed_storage_ids.length === 1 && positive(row.changed_storage_ids[0])
          : row.consumed_quantity === 1));
      } else if (input.action === 'eat' || input.action === 'unpack') requireChange(row.consumed_quantity === 1);
      else if (input.action === 'book') requireChange(investmentAmount(row.held_cr));
      else if (input.action === 'recall') requireChange(creditAmount(row.returned_cr));
      else if (input.action === 'haul') requireChange(positive(row.arrives_at));
      else if (input.action === 'buy' || input.action === 'dry') requireChange(row.intent === input.action && investmentAmount(row.price));
      else requireChange(['aid_join','aid_leave','cancel','list','withdraw','dispatch'].includes(String(input.action)));
      return;
    }
    const health = fields(row.health);
    requireChange(row.consumed_quantity === 1 && typeof input.health_revision === 'number'
      && health.revision === input.health_revision + 1);
    if (input.purchase != null) requireChange(row.paid_cr === creditAmount(fields(input.purchase).unit_price));
    if (input.code === 'district-meal') {
      const serving = fields(row.serving), share = investmentAmount(fields(input.purchase).share);
      requireChange(serving.share === share && creditUnits(creditAmount(serving.personal)) + creditUnits(share) === creditUnits(creditAmount(row.paid_cr)));
    }
  }
  if (path === 'economy/goals/claim') {
    checkWorkReceipt(row);
    if (input.code === 'telegram-channel') {
      const reward = fields(row.channel_reward);
      requireChange(typeof row.operation_id === 'string' && positive(input.version) && reward.version === input.version && reward.claimed === true);
    } else if (input.code === 'telegram-link') {
      const reward = fields(row.telegram_reward);
      requireChange(reward.code === input.code && reward.claimed === true);
    } else {
      const goals = fields(row.goals).goals;
      requireChange(Array.isArray(goals) && goals.some(goal => goal.code === input.code && goal.claimed === true
        && goal.credits_cr === creditAmount(row.earned_cr)));
    }
  }
  if (path === 'economy/goals/fund') {
    checkWorkReceipt(row);
    requireChange(positive(row.pool_id) && creditAmount(row.reserved_cr) !== '0.0000');
  }
  if (resource === 'nodes' && (action === 'ground-drop' || action === 'ground-pick')) {
    checkWorkReceipt(row, id);
    requireChange(positive(row.quantity) && row.quantity === input.quantity);
  }
  if (resource === 'objects' && action === 'budget') {
    checkWorkReceipt(row, id);
    requireChange(positive(row.transfer_id) && row.contributed_cr === investmentAmount(input.amount));
    creditAmount(row.wallet_after);
  }
  if (resource === 'objects' && action === 'starter-reserve') {
    checkWorkReceipt(row, id);
    const reserve = fields(row.starter_reserve);
    requireChange(reserve.node_id === id && reserve.amount_cr === investmentAmount(input.payout_cr));
    creditAmount(reserve.reserve_cr);
    creditAmount(row.available_budget_cr);
  }
  if (resource === 'objects' && action === 'gather') {
    checkWorkReceipt(row, id);
    // Older servers only returned the item name and quantity.
    requireChange((row.gather_available === undefined || row.gather_available === false)
      && Array.isArray(row.gathered_items) && row.gathered_items.length
      && row.gathered_items.every(item => positive(item.quantity) && (item.item_id === undefined
        ? typeof item.name === 'string' && item.name.trim() : positive(item.item_id))));
  }
  if (resource === 'markets' && action === 'trade') {
    checkWorkReceipt(row, id);
    const trade = fields(row.trade);
    requireChange(trade.direction === input.direction && positive(trade.quantity) && trade.quantity === input.quantity);
    const unit = creditUnits(creditAmount(input.unit_price_cr));
    requireChange(creditUnits(creditAmount(trade.total_cr)) === unit * BigInt(trade.quantity));
    creditAmount(trade.burned_cr);
  }
}
