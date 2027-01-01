import { effectScope, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useWorldCommand } from '@/hooks/useWorldCommand';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { apiClient } from '@/services/httpClient';

type Fields = Record<string, unknown>;
const operation = 'a'.repeat(32);
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}

function direct(path: string, body: Fields, data: Fields, wrong: Fields) {
  it('retains the original key until a matching ' + path + ' reply arrives', async () => {
    const saved = storage();
    const ok = { operation_id: operation, ...data };
    const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(new Error('lost'))
      .mockResolvedValueOnce({ data: { ...ok, ...wrong } }).mockResolvedValueOnce({ data: ok });
    const first = effectScope(), second = effectScope();
    const open = () => useSimpleWorldCommand(ref('4.' + path), ref(1));
    try {
      const session = first.run(open)!;
      await session.submit(path, body);
      const key = session.pending.value?.key;
      expect(key).toMatch(/^[a-f0-9]{32}$/);
      expect(await session.retry()).toBeUndefined();
      expect(session.pending.value?.key).toBe(key);
      first.stop();
      const restored = second.run(open)!;
      expect(restored.pending.value).toEqual({ path, body, key });
      expect(await restored.retry()).toEqual(ok);
      expect(saved.size).toBe(0);
      expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
      expect(post.mock.calls[0]).toEqual(post.mock.calls[2]);
    } finally { first.stop(); second.stop(); }
  });
}

const build = { id: 8, node_id: 7, parent_id: 6, owner_user_id: 4, status: 'building', worked_seconds: 10, required_seconds: 120, labor_budget: '2' };
const node = { id: 7, parent_id: 6, hierarchy_level: 5, name: 'Лес', node_type: 'PLOT', owner_user_id: 4, building_kind: null, status: 'constructing', revision: 1 };
const creation = { build, node, changed_node_ids: [7] };
direct('builds', { parent_id: 6, template_id: 3 }, creation, { node: { ...node, id: 9 } });
direct('builds/8/settings', { labor_budget: '2' }, creation, { build: { ...build, id: 7 } });
direct('builds/8/heartbeat', {}, { build, work: { id: 1, build_id: 8, user_id: 4, seconds: 10 }, changed_node_ids: [7] },
  { work: { id: 1, build_id: 7, user_id: 4, seconds: 10 } });
direct('builds/8/cancel', {}, { build: { ...build, status: 'cancelled' }, return_node_id: 6, changed_node_ids: [7] }, { return_node_id: 9 });
direct('objects/7/repair', {}, { ...creation, build: { ...build, job_kind: 'repair', initial_condition: 1 } }, { changed_node_ids: [6] });

function quoted(path: string, input: Fields, data: Fields, wrong: Fields) {
  it('restores the original quote and rejects a different result for ' + path, async () => {
    const saved = storage();
    const first = effectScope(), second = effectScope();
    const completed = vi.fn();
    const open = () => useWorldCommand(ref(1), ref(4), completed);
    const quote = { quote_id: 'b'.repeat(32), expires_at: 300, server_time: 1, expected_revisions: { 'node:7': 1 }, terms: {} };
    const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(new Error('lost'));
    try {
      const session = first.run(open)!;
      await session.submit(path, input, quote);
      const pending = session.pending.value!;
      const ok = { operation_id: operation, request_key: pending.body.request_key, contract_version: 1, server_time: 20, ...data };
      post.mockResolvedValueOnce({ data: { ...ok, ...wrong } }).mockResolvedValueOnce({ data: ok });
      await session.retry();
      expect(completed).not.toHaveBeenCalled();
      expect(session.pending.value).toEqual(pending);
      first.stop();
      const restored = second.run(open)!;
      expect(restored.pending.value).toEqual(pending);
      await restored.retry();
      expect(restored.error.value).toBe('');
      expect(completed).toHaveBeenCalledTimes(1);
      expect(saved.size).toBe(0);
      expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
      expect(post.mock.calls[0]).toEqual(post.mock.calls[2]);
    } finally { first.stop(); second.stop(); }
  });
}

const rooms = { changed_node_ids: [7, 8, 6], changed_storage_ids: [2] };
for (const action of ['building-pause', 'building-repair', 'building-resume', 'repair-contract']) {
  quoted('/nodes/7/' + action, action === 'repair-contract' ? { offer_id: 3 } : {}, rooms, { changed_node_ids: [6, 8] });
}
quoted('/nodes/7/demolish', {}, { ...rooms, return_node_id: 6 }, { return_node_id: 9 });

for (const action of ['pause', 'resume', 'cancel']) {
  quoted('/nodes/7/construction-' + action, {}, { changed_node_ids: [7, 6], changed_storage_ids: [],
    ...(action === 'cancel' ? { return_node_id: 6 } : {}) }, { changed_node_ids: [7, 9], return_node_id: 6 });
}
const card = { id: 7, name: 'Дом', type: 'BUILDING', status: 'active', visibility: 'private', parent_id: 6, root_id: 1,
  revision: 3, coordinates: { x: 1, y: 1 }, child_count: 0, details: {}, actions: [], permissions: { manage: true, administer: true } };
quoted('/nodes/7/move', { reason: 'Переезд', parent_id: 6 }, { node: card, changed_node_ids: [7, 9, 6] }, { node: { ...card, parent_id: 9 } });
quoted('/nodes/7/archive', { reason: 'Архив' }, { node: { ...card, status: 'archived' }, changed_node_ids: [7, 6], return_node_id: 6 }, { node: card });

quoted('/beds/7/dig', {}, { changed_node_ids: [7], changed_storage_ids: [] }, { changed_node_ids: [8] });
for (const action of ['cancel', 'sow', 'water', 'mulch', 'harvest']) {
  quoted('/beds/7/' + action, action === 'sow' ? { crop_revision_id: 3 } : {},
    { cycle_id: 3, changed_node_ids: [7, 6], changed_storage_ids: action === 'cancel' ? [] : [2] }, { cycle_id: 0 });
}

quoted('/nodes/4/garden-publish', {name:'Огород',price:'2.0000',base_price:'1.0000'}, {changed_node_ids:[4], offer_id:3}, {offer_id:null});
quoted('/nodes/7/garden-buy', {top_up:true}, {changed_node_ids:[7,4,8]}, {changed_node_ids:[4,8]});
quoted('/nodes/8/garden-expand', {quantity:2,top_up:true}, {changed_node_ids:[8,4,9,10]}, {changed_node_ids:[4]});
quoted('/nodes/4/garden-withdraw', {}, {changed_node_ids:[4]}, {changed_node_ids:[]});

quoted('/nodes/7/harvest-buy', {inventory_id:3,quantity:1}, {changed_node_ids:[7,6], changed_storage_ids:[9,10]}, {changed_storage_ids:[9]});
quoted('/nodes/7/harvest-price', {inventory_id:3,price:null}, {changed_node_ids:[7], changed_storage_ids:[9]}, {changed_node_ids:[6]});
quoted('/nodes/7/harvest-withdraw', {inventory_id:3,quantity:1,destination_storage_id:10}, {changed_node_ids:[7], changed_storage_ids:[9,10]}, {changed_storage_ids:[9,11]});
quoted('/nodes/7/pay', {obligation_id:3}, {changed_node_ids:[7,4]}, {changed_node_ids:[4]});
for (const direction of ['buy', 'sell']) {
  const trade = { direction, quantity: 3, total_cr: '0.3000', burned_cr: '0.0000' };
  direct('markets/7/trade', {direction, quantity:3, unit_price_cr:'0.1000', inventory_id:4, profile_version:1},
    {changed_node_ids:[7,4], trade}, {trade:{...trade, total_cr:'0.3001'}});
}

it.each([408, 425, 429])('keeps the original confirmation on HTTP %i', async status => {
  const saved = storage(), scope = effectScope();
  vi.spyOn(apiClient, 'post').mockRejectedValueOnce({ isAxiosError: true, response: { status } });
  try {
    const session = scope.run(() => useWorldCommand(ref(1), ref(4), vi.fn()))!;
    await session.submit('/nodes/7/pay', {obligation_id:3}, {
      quote_id:'b'.repeat(32), expires_at:300, server_time:1, expected_revisions:{'node:7':1}, terms:{},
    });
    expect(session.pending.value?.body.request_key).toBeTruthy();
    expect(saved.size).toBe(1);
  } finally { scope.stop(); }
});

const order = {item_id:3,quantity:3,per_user_limit:2,lifetime_hours:24,unit_price:'1.0000',purpose:'Камень',initialize_starter_policy:true};
quoted('/nodes/4/order-publish', order, {changed_node_ids:[4],changed_storage_ids:[]}, {changed_node_ids:[3]});
quoted('/nodes/4/order-deliver', {order_id:12,inventory_id:31,quantity:1},
  {changed_node_ids:[4,7,7],changed_storage_ids:[6]}, {changed_storage_ids:[]});
quoted('/nodes/4/order-cancel', {order_id:12}, {changed_node_ids:[4],changed_storage_ids:[]}, {changed_node_ids:[]});
quoted('/nodes/4/invest', {amount:'20.0000',purpose:'На развитие'},
  {changed_node_ids:[4],amount:'20.0000',wallet_after:'5.0000',currency:'Cr'}, {amount:'21.0000'});
direct('economy/goals/fund', {settlement_id:4,participants:1,code:'day-1'},
  {changed_node_ids:[],pool_id:1,reserved_cr:'50.0000'}, {pool_id:0});

quoted('/nodes/4/premises-publish', {name:'Дом',kind:'house',area:2,slots:1,price:'3.0000'},
  {changed_node_ids:[4],changed_storage_ids:[],offer_id:3}, {offer_id:0});
quoted('/nodes/4/premises-withdraw', {offer_id:3}, {changed_node_ids:[4],changed_storage_ids:[]}, {changed_node_ids:[3]});
quoted('/nodes/7/premises-buy', {offer_id:3}, {changed_node_ids:[7,4,8,9],changed_storage_ids:[6],building_id:8,room_id:9}, {room_id:10});
quoted('/nodes/7/premises-buy', {offer_id:5}, {changed_node_ids:[7,4,8],changed_storage_ids:[],building_id:8,project_id:10,finish_at:1200}, {project_id:0});
quoted('/nodes/9/housing-lodge', {replace_current:true}, {changed_node_ids:[9,8,7],changed_storage_ids:[]}, {changed_node_ids:[8,7]});
quoted('/nodes/9/housing-leave', {}, {changed_node_ids:[9,8,7],changed_storage_ids:[]}, {changed_node_ids:[8,7]});

const shelter = {direct_deploy:false,end_lodging:false};
for (const action of ['claim', 'deploy', 'fold', 'lodge', 'leave']) {
  const moving = action === 'deploy' || action === 'fold';
  const rooms = moving ? [7, 9] : [7];
  const stores = moving ? [8, 10] : action === 'claim' ? [8] : [];
  quoted('/nodes/7/shelter-' + action, shelter,
    {changed_node_ids:rooms,changed_storage_ids:stores}, {changed_storage_ids:moving ? [8] : action === 'claim' ? [] : [8]});
}
quoted('/nodes/7/shelter-claim', {...shelter, direct_deploy:true},
  {changed_node_ids:[7,9],changed_storage_ids:[10]}, {changed_node_ids:[7]});

quoted('/nodes/7/shelter-repair', shelter, {changed_node_ids:[7],changed_storage_ids:[9]}, {changed_storage_ids:[]});
quoted('/storage/chest-repair', {storage_id:3,container_inventory_id:4},
  {changed_node_ids:[],changed_storage_ids:[3,8]}, {changed_storage_ids:[2,8]});
quoted('/storage/recover', {inventory_id:21}, {changed_node_ids:[7],changed_storage_ids:[5,9],recovery_storage_id:9}, {recovery_storage_id:3});
quoted('/storage/transfer', {mode:'stack',inventory_id:4,source_storage_id:3,destination_storage_id:8},
  {mode:'stack',quantity:50,remaining_quantity:0,changed_storage_ids:[3,8],changed_node_ids:[7]}, {changed_storage_ids:[8,3]});
quoted('/storage/transfer', {mode:'all',source_storage_id:8,destination_storage_id:3},
  {mode:'all',quantity:15,remaining_quantity:35,changed_storage_ids:[8,3],changed_node_ids:[7]}, {remaining_quantity:-1});
quoted('/storage/transfer', {inventory_id:4,source_storage_id:3,destination_storage_id:8,position:1,quantity:1,instance_id:9},
  {changed_node_ids:[7],changed_storage_ids:[3,8],quantity:1,inventory_id:16,instance_ids:[9]}, {instance_ids:[8]});
quoted('/workspace/craft', {node_id:7,recipe_id:3,quantity:1,output_storage_id:8,source_storage_ids:[3],equipment_instance_ids:[]},
  {changed_node_ids:[7],changed_storage_ids:[3,8],craft_result:{output:{name:'Палка',quantity:4,storage_id:8},materials:[],price_cr:'0.0000',experience:10}},
  {changed_storage_ids:[3]});

quoted('/economy/storage/2/expand', {code:'backpack-1'}, {changed_node_ids:[],changed_storage_ids:[2],capacity_after:21,paid_cr:'10.0000'},
  {changed_storage_ids:[3]});
quoted('/nodes/7/equipment-expand', {quantity:1,top_up:true}, {changed_node_ids:[7,4],changed_storage_ids:[8]}, {changed_storage_ids:[]});
quoted('/nodes/7/warehouse-expand', {top_up:true}, {changed_node_ids:[7,4],changed_storage_ids:[8],amount:'5.0000',currency:'Cr'}, {changed_node_ids:[4]});
for (const action of ['drop','pick']) {
  direct('nodes/7/ground-' + action, {inventory_id:4,revision:1,quantity:2}, {changed_node_ids:[7],quantity:2}, {quantity:3});
}

for (const action of ['enroll','level-up']) {
  quoted('/professions/3/' + action, {}, {profession_id:3,changed_node_ids:[]}, {profession_id:4});
}
direct('economy/goals/claim', {code:'day-2'},
  {changed_node_ids:[7],earned_cr:'100.0000',goals:{goals:[{code:'day-2',claimed:true,credits_cr:'100.0000'}]}},
  {earned_cr:'50.0000'});
direct('economy/goals/claim', {code:'telegram-link'},
  {changed_node_ids:[],telegram_reward:{code:'telegram-link',claimed:true}}, {telegram_reward:{code:'telegram-link',claimed:false}});

direct('start', {city_id:6}, {node,build,changed_node_ids:[6,7]}, {build:{...build,node_id:8}});
direct('start', {}, {node,changed_node_ids:[7]}, {changed_node_ids:[6]});
quoted('/onboarding/join', {settlement_id:6}, {node:{...card,type:'PLOT'},onboarding:{joined:true,starter_site_id:7},changed_node_ids:[6,7]},
  {onboarding:{joined:true,starter_site_id:8}});
for (const action of ['gather','starter']) {
  quoted('/nodes/7/supplies-' + action, {}, {changed_node_ids:[7],changed_storage_ids:[9]}, {changed_node_ids:[8]});
}
direct('objects/7/gather', {}, {changed_node_ids:[7],gather_available:false,gathered_items:[{item_id:2,quantity:3}]}, {gathered_items:[]});

const points = [{x:1,y:0},{x:-1,y:0}];
for (const action of ['explore', 'buy']) {
  const cells = [...points].reverse().map(point => ({ ...point, state:action === 'buy' ? 'open' : 'discovered' }));
  quoted('/nodes/7/map-' + action, {cells:points,top_up:false,use_elixir:false},
    {changed_node_ids:[7],cells,cell:cells[0],amount:'0.0000',currency:'Cr'}, {cells:[cells[0],cells[0]]});
}
direct('objects/7/rename', {expected_name:'Поле',name:'  Лес  '},
  {node,changed_node_ids:[6,7]}, {node:{...node,name:'Поле'}});
direct('economy/buy-elixir', {node_id:7,unit_price:'12.0000'}, {changed_node_ids:[7],paid_cr:'12.0000',quantity:1}, {quantity:2});
direct('economy/food', {code:'world-cooked-carrot',health_revision:2},
  {changed_node_ids:[],consumed_quantity:1,health:{revision:3},paid_cr:null}, {health:{revision:2}});

direct('objects/7/budget', {amount:'20.5'}, {changed_node_ids:[7],contributed_cr:'20.5000',transfer_id:3,wallet_after:'9.0000'},
  {contributed_cr:'21.5000'});
direct('objects/4/starter-reserve', {payout_cr:'5.0000',add_amount_cr:'10.0000'},
  {changed_node_ids:[4],starter_reserve:{node_id:4,amount_cr:'5.0000',reserve_cr:'10.0000'},available_budget_cr:'15.0000'},
  {starter_reserve:{node_id:4,amount_cr:'2.0000',reserve_cr:'10.0000'}});
for (const rate_bps of [0,null]) {
  quoted('/nodes/4/finance-policy', {scope:'children',rate_bps}, {changed_node_ids:[4]}, {changed_node_ids:[7]});
}
quoted('/nodes/7/collect', {}, {changed_node_ids:[7]}, {changed_node_ids:[7,8]});

quoted('/storage/tool-repair', {node_id:7,instance_id:4},
  {changed_node_ids:[7],changed_storage_ids:[3],restored:100,restored_instance_id:4}, {restored_instance_id:5});
