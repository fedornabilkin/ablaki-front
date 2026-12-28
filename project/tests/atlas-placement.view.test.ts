import { reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import AtlasPlacement from '../src/components/pages/world/AtlasPlacement.vue';

const read = vi.hoisted(() => vi.fn());
vi.mock('../src/services/api/simpleWorld', () => ({ templates: read }));
clientView(AtlasPlacement, 'components/pages/world/AtlasPlacement.vue');
const shed = { id: 1, name: 'Склад', available: true, compatible: true };
afterEach(() => { vi.resetAllMocks(); });

it('previews only eligible templates, moving the preview and linking just the local point without a command', async () => {
  read.mockResolvedValue([shed, { ...shed, id: 2, name: 'Шалаш' },
    { ...shed, id: 3, name: 'Скрыто', compatible: false }, { ...shed, id: 4, name: 'Закрыто', available: false },
    { id: 5, name: 'Неизвестно', compatible: true }]);
  const preview = vi.fn();
  const state = reactive({ point: { x: -1, y: 0 } });
  const { root, app } = mountView(AtlasPlacement, () => ({ ...state, nodeId: 7, onPreview: preview }));
  await flushView();
  const link = () => findView(root, n => n.tag === 'a')?.props.to;
  const button = (name: string) => findView(root, n => n.tag === 'button' && viewText(n) === name)!;
  expect(viewText(root)).not.toMatch(/Скрыто|Закрыто|Неизвестно/);
  expect(link()).toBeUndefined();
  button('Склад').props.onClick();
  await flushView();
  expect(link()).toEqual({ path: '/world/nodes/7', query: { cell: '-1,0' }, hash: '#build' });
  state.point = { x: 0, y: 1 };
  await flushView();
  expect(link().query.cell).toBe('0,1');
  expect(button('Склад').props['aria-pressed']).toBe(true);
  button('Шалаш').props.onClick();
  await flushView();
  expect(button('Склад').props['aria-pressed']).toBe(false);
  button('Шалаш').props.onClick();
  await flushView();
  expect(link()).toBeUndefined();
  expect(preview.mock.calls).toEqual([[true], [true], [false]]);
  expect(read.mock.calls).toEqual([[7]]);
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
  expect(read.mock.calls).toEqual([[7], [8], [8]]);
  app.unmount();
});
