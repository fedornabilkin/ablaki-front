import { h, reactive, type SetupContext } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldHelpHint from '../src/components/pages/world/WorldHelpHint.vue';
import AtlasPlacement from '../src/components/pages/world/AtlasPlacement.vue';

vi.mock('naive-ui', () => ({
  NPopover: { setup: (_: unknown, { slots }: SetupContext) => () => h('div', [slots.trigger?.(), slots.default?.()]) },
}));
const read = vi.hoisted(() => vi.fn());
vi.mock('../src/services/api/simpleWorld', () => ({ templates: read }));
clientView(WorldHelpHint, 'components/pages/world/WorldHelpHint.vue');
clientView(AtlasPlacement, 'components/pages/world/AtlasPlacement.vue');
const shed = { id: 1, name: 'Склад', kind: 'CHEST', build_seconds: 90, economy: { price_cr: '2.1250' }, available: true, compatible: true };
afterEach(() => { vi.resetAllMocks(); });

it('previews only eligible templates, moving the preview without navigation or a command', async () => {
  read.mockResolvedValue([shed, { ...shed, id: 2, name: 'Шалаш' },
    { ...shed, id: 3, name: 'Скрыто', compatible: false }, { ...shed, id: 4, name: 'Огород', available: false, unavailable_reason: 'Не хватает досок' },
    { id: 5, name: 'Неизвестно', compatible: true }]);
  const preview = vi.fn();
  const state = reactive({ point: { x: -1, y: 0 } });
  const { root, app } = mountView(AtlasPlacement, () => ({ ...state, nodeId: 7, onPreview: preview }));
  await flushView();
  const link = () => findView(root, n => n.tag === 'a')?.props.to;
  const button = (name: string) => findView(root, n => n.tag === 'button' && viewText(n).includes(name) && n.props.class?.includes('build-tile'))!;
  expect(viewText(root)).not.toMatch(/Скрыто|Неизвестно|Место · 1 клетка|Занято/);
  expect(viewText(button('Склад'))).toMatch(/2.125.*Доступно/);
  expect(findView(button('Склад'), n => n.props.icon === 'box')).toBeDefined();
  expect(button('Огород').props.disabled).toBe(true);
  expect(button('Огород').props.title).toBe('Не хватает досок');
  expect(viewText(button('Огород'))).toContain('Недоступно');
  button('Огород').props.onClick();
  expect(preview).not.toHaveBeenCalled();
  expect(link()).toBeUndefined();
  button('Склад').props.onClick();
  await flushView();
  expect(link()).toBeUndefined();
  state.point = { x: 0, y: 1 };
  await flushView();
  expect(link()).toBeUndefined();
  expect(button('Склад').props['aria-pressed']).toBe(true);
  button('Шалаш').props.onClick();
  await flushView();
  expect(button('Склад').props['aria-pressed']).toBe(false);
  button('Шалаш').props.onClick();
  await flushView();
  expect(link()).toBeUndefined();
  expect(preview.mock.calls).toEqual([[true], [true], [false]]);
  expect(read.mock.calls).toEqual([[7, false, { x: -1, y: 0 }], [7, false, { x: 0, y: 1 }]]);
  app.unmount();
});

it('discards a previous camp response, handles a failed read and an empty retry', async () => {
  const late = Promise.withResolvers<typeof shed[]>();
  read.mockReturnValueOnce(late.promise).mockRejectedValueOnce(new Error('denied')).mockResolvedValueOnce([]);
  const state = reactive({ nodeId: 7 });
  const { root, app } = mountView(AtlasPlacement, () => ({ key: state.nodeId, ...state, point: { x: 0, y: 0 } }));
  state.nodeId++;
  await flushView();
  late.resolve([shed]);
  await flushView();
  expect(viewText(root)).not.toMatch(/Склад|denied/);
  findView(root, n => n.tag === 'button' && viewText(n) === 'Повторить')!.props.onClick();
  await flushView();
  expect(viewText(root)).toContain('Доступных построек пока нет');
  expect(read.mock.calls).toEqual([7, 8, 8].map(id => [id, false, { x: 0, y: 0 }]));
  app.unmount();
});

it('ignores a late catalogue from another point and drops the stale allowed action', async () => {
  const late = Promise.withResolvers<typeof shed[]>();
  read.mockReturnValueOnce(late.promise).mockResolvedValueOnce([{ ...shed, available: false, unavailable_reason: 'Клетка занята' }]);
  const state = reactive({ point: { x: 1, y: 0 } });
  const { root, app } = mountView(AtlasPlacement, () => ({ ...state, nodeId: 7 }));
  state.point.x = -1;
  await flushView();
  late.resolve([shed]);
  await flushView();
  const tile = findView(root, n => n.tag === 'button' && n.props.class?.includes('build-tile'))!;
  expect(tile.props.disabled).toBe(true);
  expect(tile.props.title).toBe('Клетка занята');
  app.unmount();
});
