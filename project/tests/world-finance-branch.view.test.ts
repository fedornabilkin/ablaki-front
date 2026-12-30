import { expect, it, vi } from 'vitest';
import { effectScope, h, reactive, ref } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldEconomyPanel from '../src/components/pages/world/WorldEconomyPanel.vue';
import WorldBudgetGrant from '../src/components/pages/world/WorldBudgetGrant.vue';
import WorldBudgetCollection from '../src/components/pages/world/WorldBudgetCollection.vue';
import WorldFinanceReport from '../src/components/pages/world/WorldFinanceReport.vue';
import { budgetBranch } from '../src/entities/world/budgetTree';
import AtlasBudgetSummary from '../src/components/pages/world/AtlasBudgetSummary.vue';
import WorldTransferForm from '../src/components/pages/world/WorldTransferForm.vue';
import { useListQuery } from '../src/hooks/useListQuery';

const api = vi.hoisted(() => ({ economy: vi.fn(), report: vi.fn(), preview: vi.fn() }));
const route = reactive({ hash: '#finance-report', query: {} as Record<string, string> });
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({}) }));
vi.mock('../src/components/ListFilters.vue', () => ({ default: () => null }));
vi.mock('../src/components/PagePager.vue', () => ({ default: () => null }));
vi.mock('../src/components/pages/world/WorldHelpHint.vue', () => ({ default: () => null }));
vi.mock('../src/services/api/worldEconomy', () => ({ loadNodeEconomy: api.economy, previewBudgetCollection: api.preview }));
vi.mock('../src/services/api/worldFinanceReport', async original => ({
  ...await original<typeof import('../src/services/api/worldFinanceReport')>(), loadFinanceReport: api.report,
}));
vi.mock('naive-ui', () => {
  const block = (tag: string) => ({ setup: (_: unknown, { slots, attrs }: any) => () => h(tag, attrs, slots.default?.()) });
  const modal = { props: ['show'], setup: (props: any, { slots }: any) => () => props.show ? h('section', { role: 'dialog' }, slots.default?.()) : null };
  return { NModal: modal, NAlert: block('aside'), NSpin: block('span'), NButton: block('button'), NPopover: block('div') };
});

clientView(WorldEconomyPanel, 'components/pages/world/WorldEconomyPanel.vue');
clientView(WorldBudgetGrant, 'components/pages/world/WorldBudgetGrant.vue');
clientView(WorldBudgetCollection, 'components/pages/world/WorldBudgetCollection.vue');
clientView(WorldFinanceReport, 'components/pages/world/WorldFinanceReport.vue');

it('refreshes a changed free balance and requires a new calculation before collection', async () => {
  const command = { busy: ref(false), pending: ref(null), submit: vi.fn() };
  const available = ref('2.0000');
  const level = 1;
  const result = { amount: '1.9999', count: 1, input: { level }, quote: { quote_id: 'b'.repeat(32) } };
  api.preview.mockResolvedValue(result);
  const { root, app } = mountView(WorldBudgetCollection, () => ({ nodeId: 5, writable: true, command,
    balances: { available: available.value, budget: '3.0000', first: available.value, firstTwo: available.value },
    onRefresh: () => { available.value = result.amount; } }));
  const button = (label: string) => findView(root, n => n.tag === 'button' && viewText(n).trim() === label);
  try {
    await button('1 уровень')!.props.onClick(); await flushView();
    expect(button('Подтвердить сбор')).toBeUndefined();
    button('Обновить баланс')!.props.onClick(); await flushView();
    expect(available.value).toBe('1.9999');
    expect(command.submit).not.toHaveBeenCalled();
    await button('1 уровень')!.props.onClick(); await flushView();
    const confirm = button('Подтвердить сбор')!;
    confirm.props.onClick(); confirm.props.onClick(); await flushView();
    expect(command.submit).toHaveBeenCalledExactlyOnceWith('/nodes/5/budget-collect', { level }, result.quote);
  } finally { app.unmount(); }
});

it.each(['visitor', 'denied'])('preserves branch totals across report pages and clears private data on access change (%s)', async mode => {
  route.query = {};
  api.report.mockClear();
  const node = (id: number, name: string, budget: string, children: unknown[] = []) =>
    ({ id, name, budget, can_receive: false, available: id === 3 ? '2.0000' : budget, children });
  const tree = node(1, 'Город', '10.0000', [
    node(2, 'Стоянка', '2.0000', [node(3, 'Дом', '3.0000')]),
    node(4, 'Усадьба', '0.0000', [node(5, 'Огород', '4.0000', [node(6, 'Грядка', '0.0001')])]),
  ]);
  const branch = budgetBranch(tree, tree.id, tree);
  expect(branch.children).toMatchObject({ first: '2.0000', firstTwo: '8.0000', available: '8.0001', budget: '9.0001' });
  const owner = { unified: true, balances: { ...tree, reserved: '0.0000', treasury: '0.0000' },
    branch, children: branch.children, others: [], wallet_ready: true, can_invest: false };
  api.economy.mockResolvedValueOnce(owner);
  api.report.mockImplementation(async (_id, { page }) => ({ flows: [], balances: [], items: [
    { id: page, amount: '1.0000', at: 1, purpose: 'Частная операция ' + page, kind: 'budget_collection', direction: 'incoming' },
  ] }));
  const revision = ref(1), session = ref(1), command = { busy: ref(false), pending: ref(null) };
  const { root, app } = mountView(WorldEconomyPanel, () => ({ nodeId: 1, revision: revision.value, session: session.value, command }));
  const totals = () => {
    const summary = viewText(findView(root, n => String(n.props.class).includes('finance-summary'))!);
    for (const amount of ['19.0001', '9.0001', '8.0001']) expect(summary.split(/\s+/)).toContain(amount);
  };
  const toggle = async (label: string) => {
    findView(root, n => n.props['aria-label'] === label)!.props.onClick();
    await flushView();
    totals();
  };
  try {
    await flushView();
    expect(viewText(root)).toContain('Частная операция 1');
    await toggle('Раскрыть: Усадьба');
    await toggle('Раскрыть: Огород');
    expect(viewText(root)).toContain('Грядка');
    route.query = { finance_page: '2', finance_q: 'операция' };
    await flushView();
    expect(viewText(root)).toContain('Частная операция 2');
    expect(api.economy).toHaveBeenCalledTimes(1);
    totals();
    await toggle('Свернуть: Усадьба');
    expect(viewText(root)).not.toContain('Грядка');

    const visitor = { unified: true, balances: null, wallet_ready: true };
    if (mode === 'visitor') api.economy.mockResolvedValueOnce(visitor);
    else api.economy.mockRejectedValueOnce({ isAxiosError: true, response: { status: 403, data: {} } });
    revision.value++;
    await flushView();
    expect(viewText(root)).not.toContain('19.0001');
    expect(viewText(root)).not.toContain('Частная операция');
    expect(findView(root, n => n.props.role === 'dialog')).toBeUndefined();

    let finish!: (data: unknown) => void;
    api.economy.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(visitor);
    revision.value++;
    await flushView();
    session.value++;
    await flushView();
    finish(owner);
    await flushView();
    expect(viewText(root)).not.toContain('19.0001');
    expect(api.report).toHaveBeenCalledTimes(2);
  } finally { app.unmount(); }
});

clientView(AtlasBudgetSummary, 'components/pages/world/AtlasBudgetSummary.vue');
clientView(WorldTransferForm, 'components/pages/world/WorldTransferForm.vue');

function atlasAccount(available: string) {
  const tree = { id: 1, name: 'Дом', budget: '12.0000', available, can_receive: false,
    children: [{ id: 2, name: 'Склад', budget: '0.0000', available: '0.0000', can_receive: true, children: [] }] };
  const branch = budgetBranch(tree, tree.id, tree);
  return { node_id: 1, unified: true, branch, others: [], children: branch.children,
    wallet_ready: true, can_invest: true, can_grant: true,
    balances: { budget: tree.budget, available, reserved: '2.0000', treasury: '0.0000' } };
}

it('opens one atlas operation at a time, ignores archive links and discards late private reads', async () => {
  route.hash = '#finance-report';
  route.query = { camera: '1,2,3', finance_page: '17' };
  const command = { busy: ref(false), pending: ref(null), submitTransfer: vi.fn(), submit: vi.fn() };
  const session = ref(1), paymentRevision = ref(0), writable = ref(true), onBalance = vi.fn();
  api.economy.mockReset().mockResolvedValueOnce(atlasAccount('10.0000')).mockResolvedValueOnce(atlasAccount('10.0001'));
  api.report.mockReset().mockResolvedValue({ items: [], flows: [], balances: [], now: 1 });
  const { root, app } = mountView(WorldEconomyPanel, () => ({ atlas: true, writable: writable.value,
    session: session.value, nodeId: 1, command, revision: 1, paymentRevision: paymentRevision.value, onBalance }));
  const button = (label: string) => findView(root, n => n.tag === 'button' && n.props['aria-label'] === label);
  const input = () => findView(root, n => n.tag === 'input');
  try {
    await flushView();
    expect(input()).toBeUndefined();
    expect(api.report).not.toHaveBeenCalled();
    expect(onBalance).toHaveBeenLastCalledWith('10.0000');
    button('Пополнить')!.props.onClick(); await flushView();
    expect(input()).toBeDefined();
    button('Передать')!.props.onClick(); await flushView();
    expect(viewText(root)).toContain('Склад');
    expect(viewText(root)).not.toContain('Из личного кошелька');
    button('Финансовый отчёт')!.props.onClick(); await flushView();
    expect(api.report).toHaveBeenCalledExactlyOnceWith(1, expect.objectContaining({ page: 1 }));
    expect(viewText(root)).not.toContain('Склад');
    writable.value = false; paymentRevision.value++; await flushView();
    expect(onBalance).toHaveBeenLastCalledWith('10.0001');
    expect(viewText(root)).toContain('10.0001');
    expect(button('Передать')).toBeUndefined();
    expect(button('Собрать')).toBeUndefined();
    expect(button('Пополнить')).toBeUndefined();
    let done!: (value: unknown) => void;
    api.economy.mockImplementationOnce(() => new Promise(resolve => { done = resolve; }))
      .mockResolvedValueOnce({ balances: null, wallet_ready: true });
    button('Обновить счета')!.props.onClick(); await flushView();
    session.value++; await flushView();
    done(atlasAccount('11.0000')); await flushView();
    expect(onBalance).toHaveBeenLastCalledWith(null);
    expect(button('Финансовый отчёт')).toBeUndefined();
    expect(viewText(root)).not.toContain('11');
    expect(command.submitTransfer).not.toHaveBeenCalled();
    expect(command.submit).not.toHaveBeenCalled();
    expect(route.query).toEqual({ camera: '1,2,3', finance_page: '17' });
  } finally { app.unmount(); }
});

it('only reconciles a pending payment of this budget on explicit request, once', async () => {
  const command = { busy: ref(false), pending: ref({ path: '/nodes/11/invest' }), retry: vi.fn().mockResolvedValue({}) };
  const writable = ref(true);
  api.economy.mockResolvedValueOnce(atlasAccount('0.0000'));
  const { root, app } = mountView(WorldEconomyPanel, () => ({ atlas: true, writable: writable.value,
    session: 1, nodeId: 1, command, revision: 1 }));
  const check = () => findView(root, n => n.tag === 'button' && viewText(n).trim() === 'Проверить результат');
  try {
    await flushView();
    expect(check()).toBeUndefined();
    command.pending.value = { path: '/nodes/1/map-purchase' }; await flushView();
    expect(check()).toBeUndefined();
    writable.value = false;
    command.pending.value = { path: '/nodes/1/invest' }; await flushView();
    expect(check()).toBeUndefined();
    writable.value = true; await flushView();
    expect(command.retry).not.toHaveBeenCalled();
    check()!.props.onClick(); check()!.props.onClick(); await flushView();
    expect(command.retry).toHaveBeenCalledTimes(1);
  } finally { app.unmount(); }
});

it('keeps pages and filters local to the budget without replacing the atlas URL', async () => {
  route.query = { camera: '2,3,1', utm_source: 'game', finance_q: 'outside' };
  const scope = effectScope();
  try {
    const list = scope.run(() => useListQuery({ direction: '' }, { prefix: 'finance', local: true }))!;
    expect(list.search.value).toBe('');
    list.page.value = 3; await flushView();
    expect(list.page.value).toBe(3);
    list.filters.value = { direction: 'incoming' }; await flushView();
    expect(list.page.value).toBe(1);
    expect(list.params.value['filter[direction]']).toBe('incoming');
    expect(route.query).toEqual({ camera: '2,3,1', utm_source: 'game', finance_q: 'outside' });
  } finally { scope.stop(); }
});

it('does not resend an unconfirmed investment after the server revoked that action', async () => {
  const command = { busy: ref(false), pending: ref({ path: '/nodes/1/invest' }), retry: vi.fn() };
  api.economy.mockResolvedValueOnce({ ...atlasAccount('3.0000'), can_invest: false });
  const { root, app } = mountView(WorldEconomyPanel, () => ({ atlas: true, writable: true, session: 1, nodeId: 1, command, revision: 1 }));
  try {
    await flushView();
    expect(viewText(root)).toContain('Результат операции пока неизвестен');
    expect(viewText(root)).not.toContain('Проверить результат');
    expect(command.retry).not.toHaveBeenCalled();
  } finally { app.unmount(); }
});
