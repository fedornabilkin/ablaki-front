import { expect, it, vi } from 'vitest';
import { h, reactive, ref } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldEconomyPanel from '../src/components/pages/world/WorldEconomyPanel.vue';
import WorldBudgetGrant from '../src/components/pages/world/WorldBudgetGrant.vue';
import WorldBudgetCollection from '../src/components/pages/world/WorldBudgetCollection.vue';
import WorldFinanceReport from '../src/components/pages/world/WorldFinanceReport.vue';
import { budgetBranch } from '../src/entities/world/budgetTree';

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
