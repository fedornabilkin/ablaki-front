import { ref, shallowRef } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import AtlasCellActions from '../src/components/pages/world/AtlasCellActions.vue';
import type { WorldMapData } from '../src/entities/world/types';
import { parseCellSurvey } from '../src/services/api/world';
import { checkCommandReceipt } from '../src/services/api/worldCommandReceipt';
import { childGrid, explorationHint } from '../src/entities/world/cellSurvey';

const { quote, track, promote } = vi.hoisted(() => ({ quote: vi.fn(), track: vi.fn(), promote: vi.fn() }));
vi.mock('../src/services/api/world', async original => ({
  ...await original<typeof import('../src/services/api/world')>(), previewMapCells: quote, loadExplorer: track, previewProfession: promote,
}));
clientView(AtlasCellActions, 'components/pages/world/AtlasCellActions.vue');
afterEach(() => vi.resetAllMocks());

const validQuote = { server_time: 100, expires_at: 160, expected_revisions: { 'node:17': 1 } };
const point = { x: 1, y: 0 };
const centre = { x: 0, y: 0 };
const next = { x: 2, y: 0 };
function fixture(): WorldMapData {
  return { node_id: 17, pricing: { single_prices: [{ ring: 2, price: '3.0000' }] } as WorldMapData['pricing'], cells: [{ ...point, state: 'open' }], items: [], can_expand: true, exploration: {
    level: 2, max_level_per_node: 3, allowed: true, reason: '', elixir_quantity: 0,
    survey: parseCellSurvey({ level: 5, maps: [{ ...point, grid: '0000000000222000000000000', below: [], offer: { known: 3, remaining: '66.0000', parts: Array(25).fill('3.0000') } }],
      blocked: [{ ...next, reason: 'Исследуйте средний ряд. Готово 3 из 5.' }] }),
  } };
}
function view(initial = point) {
  const map = ref(fixture()), selected = ref(initial), revision = ref(1);
  const submit = vi.fn(), path = ref<typeof point[]>([]);
  const command = { busy: ref(false), pending: ref<{path:string} | null>(null), submit };
  const tools = shallowRef<InstanceType<typeof AtlasCellActions>>();
  const { root, app } = mountView(AtlasCellActions, () => ({
    ref: tools, revision: revision.value, command, path: path.value, map: map.value, point: selected.value, disabled: false,
  }));
  const click = async (label: string) => {
    const button = findView(root, n => n.tag === 'button' && (viewText(n).trim() === label ||
      n.props['aria-label']?.startsWith(label)));
    expect(button, label).toBeDefined();
    expect(button!.props.disabled).toBeFalsy();
    button!.props.onClick();
    await flushView();
  };
  const zoom = async () => {
    expect(tools.value?.canEnter).toBe(true);
    expect(viewText(root)).not.toContain('Клетки внутри');
    path.value = [...path.value, selected.value];
    selected.value = centre;
    await flushView();
  };
  return { zoom, root, tools, click, revision, command, text: () => viewText(root), submit, app, map, selected, path };
}

it('blocks missing strips and shows the direction and count without submitting anything', async () => {
  const v = view(next);
  expect(v.text()).toMatch(/средний ряд.*3 из 5/);
  expect(v.text()).not.toContain('Исследовать');
  expect(quote).not.toHaveBeenCalled();
  expect(v.submit).not.toHaveBeenCalled();
  v.app.unmount();
});

it('keeps the path after refresh, needs two discoveries but no purchase to complete the row', async () => {
  const v = view();
  await v.zoom();
  expect(v.text()).toContain('Ряд 3/5');
  v.selected.value = next; await flushView();
  expect(v.text()).toContain('исследуйте клетку (1, 0)');
  v.selected.value = point; await flushView();
  const input = { path: [point], cells: [point], use_elixir: false, top_up: false };
  const preview = { terms: { ...input, price: '0.0000', action: 'explore', node_id: 17 } };
  quote.mockResolvedValueOnce(preview);
  await v.click('Исследовать');
  expect(v.submit.mock.calls).toEqual([['/nodes/17/map-explore', input, preview]]);
  const updated = fixture();
  updated.exploration!.survey!.maps[0].grid = '0000000000222110000000000';
  v.map.value = updated;
  await flushView();
  expect(v.text()).toContain('Ряд 5/5');
  expect(explorationHint(updated, [point], next)).toBe('');
  expect(findView(v.root, n => n.props.class === 'grid')).toBeUndefined();
  v.app.unmount();
});

it('grants all L7 positions below each owned L6 position, without a second purchase', async () => {
  const v = view();
  expect(childGrid(v.map.value, [point, point])).toBeUndefined();
  expect(childGrid(v.map.value, [point, centre])).toBe('2'.repeat(25));
  await v.zoom();
  await v.zoom();
  expect(v.tools.value?.canEnter).toBe(false);
  expect(v.text()).toContain('без доплаты');
  expect(v.tools.value?.action).toBeUndefined();
  expect(quote).not.toHaveBeenCalled();
  v.app.unmount();
});

it('rejects a quote from a different branch and buys an L6 cell only on its own quote', async () => {
  const v = view();
  v.map.value.exploration!.survey!.maps[0].grid = '0000000000222110000000000';
  await v.zoom();
  v.selected.value = next; await flushView();
  const input = { path: [point], cells: [next], use_elixir: false, top_up: false };
  const preview = { ...validQuote, terms: { ...input, price: '3.0000', personal_charge: '0.0000', action: 'buy', node_id: 17 } };
  quote.mockResolvedValueOnce({ terms: { ...preview.terms, path: [centre] } }).mockResolvedValueOnce(preview);
  await v.click('Приобрести');
  expect(v.submit).not.toHaveBeenCalled();
  await v.click('Приобрести');
  expect(v.text()).toContain('Стоимость 3 Cr');
  expect(v.submit.mock.calls).toEqual([['/nodes/17/map-buy', input, preview]]);
  v.app.unmount();
});

it('discards a late quote when the map changes and rejects another grid in the receipt', async () => {
  const v = view();
  await v.zoom();
  v.selected.value = point; await flushView();
  const late = Promise.withResolvers<unknown>();
  quote.mockReturnValueOnce(late.promise);
  await v.click('Исследовать');
  v.map.value = fixture();
  await flushView();
  const input = { path: [point], cells: [point], use_elixir: false, top_up: false };
  late.resolve({ terms: { ...input, price: '0.0000', action: 'explore', node_id: 17 } });
  await flushView();
  expect(v.submit).not.toHaveBeenCalled();
  v.app.unmount();
  const result = { changed_node_ids: [17], amount: '0.0000', server_time: 1, contract_version: 1, operation_id: 'a', request_key: 'r' };
  const cell = { ...point, state: 'discovered' };
  const check = (path?: typeof point[]) => checkCommandReceipt('/nodes/17/map-explore', input, { cell, path }, result);
  expect(() => check()).toThrow();
  expect(() => check([centre])).toThrow();
  expect(() => check([point])).not.toThrow();
  expect(() => parseCellSurvey({ level: 5, maps: [{ ...point, grid: '2', below: [] }], blocked: [] })).toThrow();
});

it('checks explorer progress on demand, leaving enrolment and level-up as separate deliberate actions', async () => {
  const v = view();
  v.map.value.exploration!.level = 1;
  await v.zoom();
  v.selected.value = point; await flushView();
  expect(track).not.toHaveBeenCalled();
  const status = { id: 8, enrolled: false, level: 1, xp: 0 };
  const proposal = { terms: { profession_id: 8 } };
  track.mockResolvedValueOnce(status);
  promote.mockResolvedValue(proposal);
  v.submit.mockResolvedValue({});
  await v.click('Профессия «Исследователь»');
  expect(v.submit).not.toHaveBeenCalled();
  await v.click('Стать исследователем');
  expect(v.submit).toHaveBeenCalledWith('/professions/8/enroll', {}, proposal);
  track.mockResolvedValueOnce({ ...status, enrolled: true, xp: 30, next: { available: true, required_xp: 30, level: 2 } });
  await v.click('Профессия «Исследователь»');
  expect(v.text()).toContain('Опыт 30 из 30');
  await v.click('Повысить до уровня 2');
  expect(v.submit).toHaveBeenCalledWith('/professions/8/level-up', {}, proposal);
  expect(v.submit).toHaveBeenCalledTimes(2);
  expect(quote).not.toHaveBeenCalled();
  v.app.unmount();
});

it('stops at a changed price and ignores duplicate taps on the accepted quote', async () => {
  const v = view(next);
  delete v.map.value.exploration!.survey; // Pre-survey map with a server ring price.
  v.map.value.cells = [{ ...next, state: 'discovered' }];
  await flushView();
  const input = { cells: [next], use_elixir: false, top_up: false };
  const preview = { ...validQuote, terms: { ...input, price: '4.0000', personal_charge: '0.0000', action: 'buy', node_id: 17 } };
  quote.mockResolvedValueOnce(preview);
  await v.click('Приобрести');
  expect(v.submit).not.toHaveBeenCalled();
  expect(v.text()).toContain('Цена изменилась');
  expect(v.text()).toContain('Стоимость 4 Cr');
  v.submit.mockResolvedValueOnce({ changed_node_ids: [17] });
  await Promise.all([v.click('Приобрести'), v.click('Приобрести')]);
  expect(v.submit.mock.calls).toEqual([['/nodes/17/map-buy', input, preview]]);
  v.app.unmount();
});

it.each(['explore', 'buy'] as const)('shows %s progress until the command settles and stops on failure', async action => {
  const v = view();
  await v.zoom();
  const buy = action === 'buy';
  if (buy) v.map.value.exploration!.survey!.maps[0].grid = '0000000000222110000000000';
  v.selected.value = buy ? next : point;
  await flushView();
  const terms = Promise.withResolvers<unknown>(), sent = Promise.withResolvers<unknown>();
  quote.mockReturnValueOnce(terms.promise);
  v.submit.mockReturnValueOnce(sent.promise);
  const primary = () => findView(v.root, n => n.tag === 'button' && n.props.class === 'primary')!;
  const spinner = () => findView(primary(), n => n.props.icon === 'spinner');
  const tap = primary().props.onClick;
  tap(); tap();
  await flushView();
  expect(quote).toHaveBeenCalledOnce();
  expect(primary().props.disabled).toBe(true);
  expect(primary().props['aria-busy']).toBe(true);
  expect(spinner()?.props.spin).toBe(true);
  expect(v.text()).toContain(buy ? 'Покупаем клетку' : 'Исследуем клетку');
  terms.resolve({ ...validQuote, terms: { ...quote.mock.calls[0][2], node_id: 17, action,
    price: buy ? '3.0000' : '0.0000', personal_charge: '0.0000' } });
  await flushView();
  tap();
  expect(v.submit).toHaveBeenCalledOnce();
  expect(spinner()).toBeDefined();
  sent.resolve(undefined);
  await flushView();
  expect(spinner()).toBeUndefined();
  expect(primary().props.disabled).toBe(false);
  expect(v.tools.value?.progress).toBe('');
  v.app.unmount();
});

it('uses the owner offer, blocks an incomplete yard, and never shows the ring price for one share', async () => {
  const v = view();
  const offer = { known:3, remaining:'1.7600', parts:Array(25).fill('0.0800') };
  const entry = v.map.value.exploration!.survey!.maps[0];
  entry.offer = offer;
  v.map.value.cells[0].state='discovered';
  await flushView();
  expect(v.text()).toContain('3 из 25');
  expect(v.tools.value?.action).toBeUndefined();
  expect(v.tools.value?.canEnter).toBe(true);
  entry.grid='1'.repeat(25);
  entry.offer!.known=25;
  await flushView();
  expect(v.tools.value?.action?.label).toContain('1.76 Cr');
  await v.zoom();
  expect(v.tools.value?.action?.label).toContain('0.08 Cr');
  expect(v.submit).not.toHaveBeenCalled();
  v.app.unmount();
});

it('rejects malformed or negative share amounts', () => {
  const data = fixture().exploration!.survey!;
  data.maps[0].offer={known:3,remaining:'1.7600',parts:Array(25).fill('0.0800')};
  expect(parseCellSurvey(data)?.maps[0].offer?.parts).toHaveLength(25);
  data.maps[0].offer.parts[23]='-1.0000';
  expect(()=>parseCellSurvey(data)).toThrow();
  data.maps[0].offer.parts.length=2;
  expect(()=>parseCellSurvey(data)).toThrow();
});

it('points to the floating action by the cell without duplicating purchase in the card', async () => {
  const map = fixture();
  map.cells[0].state = 'discovered';
  map.exploration!.survey!.maps[0].offer!.known = 25;
  const command = { busy: ref(false), pending: ref<{path:string} | null>(null), submit: vi.fn() };
  const { root, app } = mountView(AtlasCellActions, () => ({ docked: true, command, path: [], map, point, disabled: false }));
  try {
    await flushView();
    expect(viewText(root)).toContain('кнопка рядом с выбранной клеткой');
    expect(findView(root, n => n.tag === 'button' && viewText(n).includes('Приобрести'))).toBeFalsy();
    expect(command.submit).not.toHaveBeenCalled();
  } finally { app.unmount(); }
});

function sale() {
  const map = fixture();
  map.cells[0].state = 'discovered';
  map.exploration!.survey!.maps[0].offer!.known = 25;
  return map;
}
function personalQuote(revision = 1) {
  return { ...validQuote, expected_revisions: { 'node:17': revision }, quote_id: 'quote-' + revision,
    terms: { node_id:17, cells:[point], action:'buy', price:'66.0000', personal_charge:'1.5000' } };
}
async function optIn() {
  const v = view();
  v.map.value = sale();
  await flushView();
  findView(v.root, n => n.tag === 'input')!.props['onUpdate:modelValue'](true);
  await flushView();
  return v;
}
it('retains the payment choice across new map snapshots but requires a fresh quote and an explicit tap after a revision change', async () => {
  const fresh = personalQuote(2);
  quote.mockResolvedValueOnce(personalQuote()).mockResolvedValueOnce(fresh);
  const v = await optIn();
  try {
    expect(v.text()).toContain('С личного баланса');
    v.map.value = sale();
    v.selected.value = { ...point };
    v.path.value = [];
    await flushView();
    expect(v.text()).toContain('С личного баланса');
    v.map.value = sale();
    v.revision.value++;
    await flushView();
    expect(v.text()).not.toContain('С личного баланса');
    expect(v.text()).toContain('Уточните стоимость');
    expect(quote).toHaveBeenCalledOnce();
    await v.click('Уточнить стоимость');
    expect(quote.mock.calls[1][2]).toMatchObject({ top_up:true });
    expect(v.submit).not.toHaveBeenCalled();
    await v.click('Приобрести');
    expect(v.submit.mock.calls).toEqual([['/nodes/17/map-buy', quote.mock.calls[1][2], fresh]]);
  } finally { v.app.unmount(); }
});

it('expires the personal amount by server lifetime and will not submit a stale revision', async () => {
  vi.useFakeTimers();
  quote.mockResolvedValueOnce(personalQuote()).mockResolvedValueOnce(personalQuote(2));
  const v = await optIn();
  try {
    await vi.advanceTimersByTimeAsync(60001);
    expect(v.text()).toContain('Срок предложения истёк');
    expect(v.text()).not.toContain('С личного баланса');
    await v.click('Уточнить стоимость');
    expect(v.text()).toContain('Версия карты изменилась');
    expect(v.submit).not.toHaveBeenCalled();
  } finally { v.app.unmount(); vi.useRealTimers(); }
});

it('discards a delayed personal preview after refresh and never silently switches to a budget purchase', async () => {
  const late = Promise.withResolvers<unknown>();
  quote.mockReturnValueOnce(late.promise).mockResolvedValueOnce(personalQuote(2));
  const v = await optIn();
  try {
    v.map.value = sale();
    v.revision.value++;
    await flushView();
    late.resolve(personalQuote());
    await flushView();
    expect(v.text()).not.toContain('С личного баланса');
    await v.click('Уточнить стоимость');
    expect(quote.mock.calls[1][2].top_up).toBe(true);
    expect(v.submit).not.toHaveBeenCalled();
  } finally { v.app.unmount(); }
});

it('invalidates an offer for a changed price, inaccessible cell or unverified payer account', async () => {
  const preview = personalQuote();
  quote.mockResolvedValueOnce({ ...preview, expected_revisions: { 'node:17':1, 'account:10':9 } }).mockResolvedValueOnce(preview);
  const v = await optIn();
  try {
    v.map.value = sale();
    await flushView();
    expect(v.text()).not.toContain('С личного баланса');
    await v.click('Уточнить стоимость');
    v.map.value.exploration!.survey!.maps[0].offer!.remaining = '77.0000';
    await flushView();
    expect(v.text()).not.toContain('Стоимость 66');
    expect(v.text()).toContain('Уточните стоимость');
    v.map.value.can_expand = false;
    await flushView();
    expect(v.tools.value?.action).toBeUndefined();
    expect(findView(v.root, n => n.tag === 'input')).toBeUndefined();
    v.map.value = sale();
    await flushView();
    expect(v.text()).not.toContain('С личного баланса');
    expect(quote).toHaveBeenCalledTimes(2);
    expect(v.submit).not.toHaveBeenCalled();
  } finally { v.app.unmount(); }
});

it('cannot reuse the physical cell token or payment source at matching coordinates in a nested map', async () => {
  quote.mockResolvedValueOnce(personalQuote());
  const v = await optIn();
  try {
    v.map.value.exploration!.survey!.maps[0].grid = '1'.repeat(25);
    v.path.value = [point];
    await flushView();
    expect(v.text()).not.toContain('С личного баланса');
    expect(v.text()).toContain('Стоимость 3 Cr');
    const input = { top_up:false, path:[point], cells:[point], use_elixir:false };
    quote.mockResolvedValueOnce({ ...validQuote, terms: { ...input, node_id:17, action:'buy', price:'3.0000', personal_charge:'0.0000' } });
    await v.click('Приобрести');
    expect(quote.mock.calls[1][2]).toEqual(input);
    expect(v.submit.mock.calls[0][1]).toEqual(input);
  } finally { v.app.unmount(); }
});

it('keeps an in-flight purchase locked and never replays the command after an uncertain result', async () => {
  quote.mockResolvedValueOnce(personalQuote());
  const v = await optIn();
  const sent = Promise.withResolvers<undefined>();
  v.submit.mockReturnValueOnce(sent.promise);
  try {
    await v.click('Приобрести');
    v.revision.value++;
    v.map.value = sale();
    await flushView();
    await v.tools.value?.action?.run();
    expect(v.submit).toHaveBeenCalledOnce();
    v.command.pending.value = { path:'/nodes/17/map-buy' };
    sent.resolve(undefined);
    await flushView();
    v.map.value = sale();
    await flushView();
    expect(v.tools.value?.busy).toBe(true);
    await v.tools.value?.action?.run();
    expect(quote).toHaveBeenCalledOnce();
    expect(v.submit).toHaveBeenCalledOnce();
  } finally { v.app.unmount(); }
});
