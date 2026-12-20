import { h, reactive } from 'vue';
import { expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import SettlementWorld from '../src/components/pages/demo/SettlementWorld.vue';
import PanMap from '../src/components/pages/demo/PanMap.vue';
import { loadWorldScreen } from '../src/services/api/world';
import type { WorldScreen } from '../src/entities/world/types';

const route = reactive({ query: {} as { node?: string } });
vi.mock('vue-router', () => ({ useRoute: () => route }));
vi.mock('naive-ui', () => ({ NModal: {}, NPopover: {} }));
vi.mock('../src/services/api/world', () => ({ loadWorldScreen: vi.fn(), worldError: () => 'Ошибка' }));
vi.mock('../src/components/navbar/MobileNav.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/RequestState.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/pages/demo/SettlementScene.vue', () => ({
  default: { setup: (_: unknown, { attrs }: any) => () => h('output', JSON.stringify(attrs.view)) },
}));
clientView(PanMap, 'components/pages/demo/PanMap.vue');
clientView(SettlementWorld, 'components/pages/demo/SettlementWorld.vue');

function sample(id: number, label: string) {
  const town = { id, label, type: 'SETTLEMENT', parent_id: null };
  return {
    navigation: { node: town, breadcrumbs: [town] },
    map: { items: [{ id: id + 1, type: 'PLOT', label: 'Стоянка', details: {}, coordinates: { x: 0, y: 1 }, child_count: 2 }] },
  } as unknown as WorldScreen;
}
it('loads the home settlement and discards a late response from a previous map', async () => {
  const load = vi.mocked(loadWorldScreen);
  const city = sample(10, 'Город');
  const home = sample(20, 'Дом');
  home.navigation!.breadcrumbs.unshift(city.navigation!.node);
  let resolve!: (value: WorldScreen) => void;
  load.mockResolvedValueOnce(home).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const { root, app } = mountView(SettlementWorld);
  await flushView();
  expect(load.mock.calls).toEqual([[null], [10]]);
  load.mockResolvedValueOnce(sample(33, 'Заречье'));
  route.query.node = '33';
  await flushView();
  resolve(city);
  await flushView();
  expect(viewText(root)).toContain('Заречье');
  expect(viewText(root)).not.toContain('Город');
  expect(findView(root, n => n.props.to === '/world/nodes/34')).toBeDefined();
  expect(findView(root, n => n.props.to?.query?.node === '34')).toBeDefined();
  app.unmount();
});

it('pans only with the active pointer, swallows drag clicks, then allows a fresh tap', async () => {
  const { root, app } = mountView(PanMap, () => ({
    label: 'Карта', area: { width: 1300, height: 900 }, focus: { x: 450, y: 360 },
  }));
  const pane = findView(root, n => n.props.role === 'group')!;
  const point = { pointerId: 7, isPrimary: true, clientX: 120, clientY: 210, target: pane, button: 0 };
  const click = { detail: 1, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  const touch = { cancelable: true, preventDefault: vi.fn() };
  pane.props.onPointerdown(point);
  pane.props.onPointermove({ ...point, pointerId: 8, clientX: 180 });
  pane.props.onPointermove({ ...point, clientY: 207 });
  await flushView();
  expect(pane.props.class).not.toContain('dragging');
  pane.props.onTouchmove(touch);
  expect(touch.preventDefault).not.toHaveBeenCalled();
  pane.props.onPointermove({ ...point, clientX: 175 });
  pane.props.onTouchmove(touch);
  expect(touch.preventDefault).toHaveBeenCalledOnce();
  await flushView();
  expect(pane.props.class).toContain('dragging');
  pane.props.onPointerup(point);
  pane.props.onClickCapture(click);
  expect(click.stopPropagation).toHaveBeenCalledTimes(1);
  pane.props.onPointerdown(point);
  pane.props.onPointerup(point);
  pane.props.onClickCapture(click);
  expect(click.stopPropagation).toHaveBeenCalledTimes(1);
  pane.props.onPointerdown(point);
  pane.props.onPointercancel(point);
  pane.props.onPointermove({ ...point, clientX: 175 });
  await flushView();
  expect(pane.props.class).not.toContain('dragging');
  app.unmount();
});
