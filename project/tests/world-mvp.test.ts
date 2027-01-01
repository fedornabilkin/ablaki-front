import { parseKitchen } from '../src/services/api/worldKitchen';
import { describe, expect, it } from 'vitest';
import { parseMvp } from '../src/services/api/worldMvp';
import { parseMining } from '../src/services/api/worldMining';
import { parseEconomyHistory } from '../src/services/api/worldEconomyHistory';
import { checklistItems, checklistKey, checklistStatus, emptyChecklist, emptyEntry, observeChecklist, parseChecklist, readChecklist, saveChecklist } from '../src/entities/world/checklist';

const mvp = () => ({ enabled: true, server_time: 100, feedback_path: '/forum/read/80',
  health: { ...health(), hp: 85, revision: 1 }, starter_funding: null, personal_credit_cr: '0.0000',
  can_fund_goals: false, second_milestone_day: null, checklist_steps: [],
  goals: [{ code: 'day-1', claimed: false, funded: true, can_claim: false, credits_cr: '50.0000', steps: [{ code: 'city_joined', completed: true, quantity: 1, required: 1 }] }],
  quotas: [{ kind: 'extraction_daily', maximum: 20, remaining: 19, restores_at: 86400 }] });

describe('persistent world acceptance checklist', () => {
  it('completes mining from the full server projection even if the funded reward omits that step', () => {
    const state = parseMvp({ ...mvp(), checklist_steps: [
      { code: 'mine_built', completed: true, quantity: 1, required: 1 },
      { code: 'mine_resources_mined', completed: true, quantity: 3, required: 1 },
    ] });
    const run = emptyChecklist(1000);
    run.entries.mine = { ...emptyEntry(), result: 'pending' };
    const observed = observeChecklist(run, state, 1200);
    expect(checklistStatus(observed.entries.mine)).toBe('pass');
    state.checklistSteps[1].completed = false;
    expect(checklistStatus(observeChecklist(emptyChecklist(), state).entries.mine)).toBe('pending');
    expect(() => parseMvp({ ...mvp(), checklist_steps: [{ code: 'mine_built', completed: 'yes', quantity: 1, required: 1 }] })).toThrow();
  });
  it('separates accounts and recreated worlds, rejects unsafe identifiers', () => {
    expect(checklistKey(1, '1:100')).not.toBe(checklistKey(2, '1:100'));
    expect(checklistKey(1, '1:100')).not.toBe(checklistKey(1, '1:101'));
    for (const owner of [0, -1, NaN, 1.5]) expect(() => checklistKey(owner, '1:100')).toThrow();
    for (const instance of ['', '../token', '1:0', 'abc', '1:1:1']) expect(() => checklistKey(1, instance)).toThrow();
    expect(parseMvp({ ...mvp(), world_instance: '1:1793300000' }).worldInstance).toBe('1:1793300000');
    expect(parseMvp(mvp()).worldInstance).toBeNull();
    expect(() => parseMvp({ ...mvp(), world_instance: '<script>' })).toThrow();
  });
  it('persists observed milestones after consumption and respects a manual failure', () => {
    const state = parseMvp({ ...mvp(), starter_funding: { status: 'paid', amount_cr: '250.0000' } });
    const run = emptyChecklist(1000);
    run.entries.starter = { ...emptyEntry(), result: 'fail', note: 'Сумма не совпала', updatedAt: 1100 };
    const observed = observeChecklist(run, state, 1200);
    expect(observed.entries.starter).toMatchObject({ result: 'fail', autoAt: 1200, note: 'Сумма не совпала' });
    expect(checklistStatus(observed.entries.starter)).toBe('fail');
    observed.entries.starter!.result = 'auto';
    expect(checklistStatus(observed.entries.starter)).toBe('pass');
    expect(observeChecklist(observed, parseMvp(mvp()), 1300)).toBe(observed);
    expect(observed.entries.starter!.autoAt).toBe(1200);
    expect(observeChecklist(run, null)).toBe(run);
  });
  it('requires all grouped steps and both claimed rewards; never passes manual checks automatically', () => {
    const state = parseMvp(mvp());
    state.goals[0].steps.push({code: 'starter_site_active', completed: true, quantity: 1, required: 1, href: null});
    state.goals[0].claimed = true;
    const partial = observeChecklist(emptyChecklist(1000), state, 1200);
    expect(checklistStatus(partial.entries.join)).toBe('pass');
    expect(checklistStatus(partial.entries.rewards)).toBe('pending');
    state.goals.push({...state.goals[0], code: 'day-2'});
    const complete = observeChecklist(partial, state, 1300);
    expect(checklistStatus(complete.entries.rewards)).toBe('pass');
    expect(checklistStatus(complete.entries.npc)).toBe('pending');
    expect(new Set(checklistItems.map(item => item.id)).size).toBe(checklistItems.length);
  });
  it('restores manual results and notes on reload without retaining unknown injected keys', () => {
    const values = new Map<string, string>(), storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    const key = checklistKey(1, '1:100'), run = emptyChecklist(1000);
    run.entries.npc = { result: 'pass', note: '15 камня, оплата 3', autoAt: null, updatedAt: 1200 };
    expect(saveChecklist(storage, key, run)).toBe(true);
    expect(readChecklist(storage, key).run).toEqual(run);
    expect(readChecklist(storage, checklistKey(2, '1:100')).run.entries).toEqual({});
    expect(parseChecklist(JSON.stringify({...run, entries: {...run.entries, foreign: {token: 'ignored'}}}))).toEqual(run);
  });
  it('rejects corrupt, oversized and incompatible storage and reports unavailable persistence', () => {
    for (const raw of ['{', 'null', '[]', JSON.stringify({...emptyChecklist(), version: 2}), JSON.stringify({...emptyChecklist(), startedAt: -1}),
      JSON.stringify({...emptyChecklist(), entries: {npc: {...emptyEntry(), note: 'x'.repeat(1501)}}}),
      JSON.stringify({...emptyChecklist(), entries: {npc: {...emptyEntry(), result: 'forged'}}}), 'x'.repeat(100001)]) {
      expect(() => parseChecklist(raw)).toThrow();
      expect(readChecklist({getItem: () => raw}, 'key').error).not.toBe('');
    }
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(readChecklist(broken, 'key').error).not.toBe('');
    expect(saveChecklist(broken, 'key', emptyChecklist())).toBe(false);
  });
});

describe('closed-test server contracts', () => {
  it('shows the accepted settlement payout instead of the default profile rate', () => {
    expect(parseMvp({...mvp(), starter_funding: {amount_cr: '80.0000'}}).targetStartCredits).toBe('80.0000');
    expect(parseMvp({...mvp(), starter_funding: null}).targetStartCredits).toBeNull();
  });
  it('keeps health revision, funded goals and exact reward credits', () => {
    expect(parseMvp(mvp())).toMatchObject({ feedback: '/forum', health: { hp: 85, revision: 1, foods: [{ restore: 4, quantity: 2 }] }, goals: [{ credits: '50.0000', funded: true, canClaim: false }] });
  });
  it('rejects unsafe feedback links, impossible health and malformed rewards', () => {
    for (const path of ['https://foreign.invalid/', '//foreign.invalid/', '/forum/read/0', '/forum/read/80?token=secret']) expect(() => parseMvp({ ...mvp(), feedback_path: path })).toThrow();
    expect(() => parseMvp({ ...mvp(), health: { ...mvp().health, hp: 101 } })).toThrow();
    expect(() => parseMvp({ ...mvp(), health: { ...mvp().health, max_hp: 50 } })).toThrow();
    expect(() => parseMvp({ ...mvp(), goals: [{ ...mvp().goals[0], credits_cr: 50 }] })).toThrow();
  });
  it('accepts the inactive profile without inventing goals or quotas', () => {
    expect(parseMvp({ ...mvp(), enabled: false, goals: [], quotas: [null] })).toMatchObject({ enabled: false, goals: [], quotas: [] });
  });
  it('accepts exact personal funds and safe action links while rejecting external navigation', () => {
    const data = { ...mvp(), personal_credit_cr: '250.0000', second_milestone_day: 5 };
    data.goals[0].steps[0] = { ...data.goals[0].steps[0], action_href: '/world/nodes/12' } as any;
    expect(parseMvp(data)).toMatchObject({ personalCredits: '250.0000', secondMilestoneDay: 5, goals: [{ steps: [{ href: '/world/nodes/12' }] }] });
    for (const action_href of ['https://foreign.invalid/', '//foreign.invalid/', '/world/nodes/0', '/world/nodes/12?token=secret']) {
      data.goals[0].steps[0] = { ...data.goals[0].steps[0], action_href } as any;
      expect(() => parseMvp(data)).toThrow();
    }
    expect(() => parseMvp({ ...mvp(), personal_credit_cr: 250 })).toThrow();
  });
  const mining = () => ({ node_id: 1, ready: true, working: false, workers: 0, produced_quantity: 2, pending_quantity: 1, seconds_per_unit: 120, server_time: 100,
    worked_seconds: 120, action_code: 'gather-log', blocked_message: 'Освободите место', quota: { maximum: 20, remaining: 18, restores_at: 86400 },
    actions: [{ code: 'gather-log', work_seconds: 120, cooldown_seconds: 0, output: [{ code: 'classic-log', name: 'Бревно', quantity: 1 }], tools: ['classic-hammer'], daily_limit: null }] });
  it('checks the requested mine and receipt metadata while allowing older receipts without changed nodes', () => {
    const saved = { ...mining(), operation_id: 'a'.repeat(32) };
    expect(parseMining(saved, 1)).toEqual(parseMining(mining()));
    expect(() => parseMining(saved, 2)).toThrow();
    expect(() => parseMining({ ...saved, operation_id: '' }, 1)).toThrow();
    expect(() => parseMining({ ...saved, changed_node_ids: [1, '2'] }, 1)).toThrow();
  });
  it('preserves a blocked completed source batch and remains compatible with legacy mining', () => {
    expect(parseMining(mining())).toMatchObject({ pending_quantity: 1, worked_seconds: 120, blocked_message: 'Освободите место', actions: [{ output: [{ quantity: 1 }] }] });
    const { actions, worked_seconds, action_code, blocked_message, quota, ...legacy } = mining();
    expect(parseMining(legacy)).toEqual(legacy);
  });
  it('rejects malformed source output and quotas before rendering actions', () => {
    expect(() => parseMining({ ...mining(), actions: [{ ...mining().actions[0], output: [{}] }] })).toThrow();
    expect(() => parseMining({ ...mining(), quota: { maximum: 20, remaining: '18', restores_at: 86400 } })).toThrow();
  });
  it('preserves the accepted storage and checks localized tool names against requirements', () => {
    const data = { ...mining(), output_storage_id: 17, actions: [{ ...mining().actions[0], experience: 5, tool_names: ['Молоток'] }] };
    expect(parseMining(data)).toMatchObject({ output_storage_id: 17, actions: [{ experience: 5, tool_names: ['Молоток'] }] });
    expect(() => parseMining({ ...data, actions: [{ ...data.actions[0], tool_names: [] }] })).toThrow();
    expect(() => parseMining({ ...data, actions: [{ ...data.actions[0], experience: -1 }] })).toThrow();
    expect(() => parseMining({ ...data, output_storage_id: -1 })).toThrow();
  });
  it('preserves server drill quantities and separates base, effective and accepted wages', () => {
    const data = {...mining(), actions: [{...mining().actions[0], tools: [], tool_names: [], output: [{code: 'classic-stone', name: 'Камень', quantity: 15}], drilling: {node_id: 7, output_multiplier: 5, reward_multiplier: 3}}],
      employment: {enabled: true, owner: false, available: true, reason: null, storage_id: 8, storages: [], base_reward_cr: '2.0000', reward_cr: '6.0000', reward_multiplier: 3, accepted_reward_cr: '3.0000'}};
    expect(parseMining(data)).toMatchObject({actions: [{output: [{quantity: 15}], tools: [], drilling: {output_multiplier: 5}}], employment: {base_reward_cr: '2.0000', reward_cr: '6.0000', accepted_reward_cr: '3.0000'}});
    for (const value of [0, 21, 2.5, '3']) expect(() => parseMining({...data, employment: {...data.employment, reward_multiplier: value}})).toThrow();
    expect(() => parseMining({...data, actions: [{...data.actions[0], drilling: {...data.actions[0].drilling, node_id: 0}}]})).toThrow();
  });
  const history = () => ({ items: [{ id: 'a'.repeat(32), source: 'commands', kind: 'world.start', classification: 'action', operation_id: 'a'.repeat(32), created_at: 100, quantity: null, amount_cr: null }],
    _meta: { totalCount: 1, currentPage: 1, pageCount: 1, perPage: 20 } });
  it('accepts real operation IDs and legacy five-decimal transfer deltas', () => {
    expect(parseEconomyHistory(history()).items[0].id).toBe('a'.repeat(32));
    const data = history();
    expect(parseEconomyHistory({ ...data, items: [{ ...data.items[0], id: 1, source: 'transfers', operation_id: null, amount_cr: '-250.00000' }] }).items[0]).toMatchObject({ id: '1', amount: '-250.00000', operation: null });
  });
  it('rejects inconsistent history totals and malformed amounts', () => {
    expect(() => parseEconomyHistory({ ...history(), _meta: { ...history()._meta, pageCount: 2 } })).toThrow();
    expect(() => parseEconomyHistory({ ...history(), items: [{ ...history().items[0], amount_cr: '1e9' }] })).toThrow();
  });
  it('keeps journal balances and transfer phases while accepting earlier responses', () => {
    const data = history();
    const item = { ...data.items[0], balance_before_cr: '250.0000', balance_after_cr: '220.0000', node_id: 8, profile_version: 2, transfer_ids: [42], transfer_phase: 'claim' };
    expect(parseEconomyHistory({ ...data, items: [item] }).items[0]).toMatchObject({ balanceBefore: '250.0000', balanceAfter: '220.0000', nodeId: 8, profileVersion: 2, transferIds: [42], transferPhase: 'claim' });
    expect(parseEconomyHistory(data).items[0]).toMatchObject({ balanceBefore: null, profileVersion: null, transferIds: [] });
    for (const change of [{ transfer_phase: 'paid' }, { transfer_ids: [-1] }, { profile_version: '2' }, { balance_after_cr: 'NaN' }])
      expect(() => parseEconomyHistory({ ...data, items: [{ ...item, ...change }] })).toThrow();
  });
});

const health = () => ({ hp: 100, max_hp: 100, revision: 4, can_eat: true, disorder_until: null,
  foods: [{ code: 'world-cooked-carrot', name: 'Печёная морковь', restore_hp: 4, kitchen_restore_hp: 15, quantity: 2,
    can_eat: true, repeat_limit: 2, repeat_remaining: 1, repeat_seconds: 21600, restores_at: null }] });
const breakfast = { code: 'breakfast', name: 'Завтрак', starts_at: 100, ends_at: 200 };
const kitchen = () => ({ node_id: 12, meal: { timezone: 'Europe/Moscow', current: breakfast, next: { ...breakfast, code: 'lunch', name: 'Обед', starts_at: 300, ends_at: 400 } }, meal_used: false, health: health(), server_time: 150 });

describe('food and meal contracts', () => {
  it('keeps dish-specific limits and full-health nutrition available', () => {
    const data = parseMvp({ ...mvp(), feedback_path: '/forum', server_time: 150, health: health(), can_fund_goals: true,
      goals: [{ code: 'day-1', claimed: false, funded: false, can_claim: false, credits_cr: '50.0000', steps: [], funding_settlement_id: 5, blocked_reason: 'Нужен резерв' }], quotas: [] });
    expect(data.health).toMatchObject({ canEat: true, foods: [{ restore: 4, kitchenRestore: 15, repeatLimit: 2, repeatRemaining: 1, repeatSeconds: 21600, canEat: true }] });
    expect(data.goals[0]).toMatchObject({ canClaim: false, blockedReason: 'Нужен резерв', fundingSettlement: 5 });
    expect(data.canFundGoals).toBe(true);
  });
  it('reads real counter availability without granting a purchase on stale or malformed stock', () => {
    const servings = { available: 1, expires_at: 250, own: false };
    const data = { ...kitchen(), servings, offer: { code: 'carrot', name: 'Морковь', unit_price: '8.0000', restore_hp: 15 } };
    expect(parseKitchen(kitchen()).stock).toBeNull();
    expect(parseKitchen(data).stock).toEqual({ available: 1, expiresAt: 250, own: false });
    expect(parseKitchen({ ...data, servings: { ...servings, own: true } }).offer).toBeNull();
    expect(parseKitchen({ ...data, servings: { ...servings, available: 0, expires_at: null } }).offer).toBeNull();
    expect(() => parseKitchen({ ...data, servings: { ...servings, expires_at: null } })).toThrow();
  });
  it('preserves the shared meal window, used flag and the next meal outside serving hours', () => {
    expect(parseKitchen(kitchen())).toMatchObject({ nodeId: 12, used: false, current: { code: 'breakfast', endsAt: 200 }, next: { code: 'lunch', startsAt: 300 } });
    expect(parseKitchen({ ...kitchen(), meal_used: true, meal: { ...kitchen().meal, current: null } })).toMatchObject({ used: true, current: null, next: { code: 'lunch' } });
  });
  it('keeps the bot elixir available during a kitchen break and rejects invalid offers', () => {
    const closed = { ...kitchen(), meal: { ...kitchen().meal, current: null }, elixir_offer: { unit_price: '12.0000', dose_seconds: 14400 } };
    expect(parseKitchen(closed)).toMatchObject({ current: null, elixir: { price: '12.0000', seconds: 14400 } });
    expect(() => parseKitchen({ ...closed, elixir_offer: { ...closed.elixir_offer, dose_seconds: 0 } })).toThrow();
  });
  it('rejects malformed windows and repeat limits before displaying an action', () => {
    expect(() => parseKitchen({ ...kitchen(), meal: { ...kitchen().meal, timezone: 'UTC' } })).toThrow();
    expect(() => parseKitchen({ ...kitchen(), meal_used: 'false' })).toThrow();
    expect(() => parseKitchen({ ...kitchen(), meal: { ...kitchen().meal, current: { ...breakfast, code: 'snack' } } })).toThrow();
    expect(() => parseKitchen({ ...kitchen(), meal: { ...kitchen().meal, current: { ...breakfast, ends_at: breakfast.starts_at } } })).toThrow();
    expect(() => parseKitchen({ ...kitchen(), health: { ...health(), foods: [{ ...health().foods[0], repeat_limit: 0 }] } })).toThrow();
  });
});

describe('private pantry projection', () => {
  const shelf = { count: 0, capacity: 36, space: 36, first: null, job: null, offer: null,
    dry: { roots: 10, price: '50.0000', terms: 'a'.repeat(64) } };
  it('preserves a legacy kitchen and accepts an exact paid basket', () => {
    expect(parseKitchen(kitchen()).pantry).toBeUndefined();
    expect(parseKitchen({ ...kitchen(), pantry: shelf }).pantry?.dry?.price).toBe('50.0000');
  });
  it('rejects incomplete amounts, simultaneous jobs or extra purchase rights', () => {
    for (const invalid of [{ space: 37 }, { count: 1 }, { dry: { ...shelf.dry, roots: 9 } },
      { dry: { ...shelf.dry, price: '0' } }, { job: { intent: 'dry' } }]) {
      expect(() => parseKitchen({ ...kitchen(), pantry: { ...shelf, ...invalid } })).toThrow();
    }
  });
});
