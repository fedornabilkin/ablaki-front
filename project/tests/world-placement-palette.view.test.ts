import { h, type SetupContext } from 'vue';
import { expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import Palette from '../src/components/pages/world/WorldPlacementPalette.vue';

const api = vi.hoisted(() => ({ loadPlacementOptions: vi.fn(), previewTransfer: vi.fn() }));
vi.mock('../src/services/api/worldStorage', () => api);
vi.mock('../src/services/api/world', () => ({ worldError: String }));
vi.mock('../src/hooks/useCampsiteCraft', () => ({ useCampsiteCraft: () => '/world' }));
vi.mock('naive-ui', () => ({
  NPopover: { setup: (_: unknown, { slots }: SetupContext) => () => slots.trigger?.() },
  NInput: () => h('input'), NSkeleton: () => null, NAlert: () => null,
  NButton: { setup: (_: unknown, { slots }: SetupContext) => () => h('button', slots.default?.()) },
}));
clientView(Palette, 'components/pages/world/WorldPlacementPalette.vue');

it('filters by server group and keeps catalogue and inventory selections distinct even with equal ids', async () => {
  vi.useFakeTimers();
  const missing = { id: 21, name: 'Наковальня', item_code: 'classic-anvil', icon: 'bed', placement_group: 'equipment', requires_crafting: true, available: false, quantity: 0, input: null };
  api.loadPlacementOptions.mockResolvedValue([missing,
    { ...missing, name: 'Верстак', item_code: 'classic-bench', requires_crafting: false, available: true, quantity: 1, input: { inventory_id: 21 } },
    { ...missing, name: 'Кровать', id: 3, icon: 'industry', placement_group: 'furnishing' },
    { ...missing, name: 'Семена', id: 4, placement_group: 'nature' },
    { ...missing, name: 'Старый ответ', item_code: undefined, id: 5, placement_group: null },
  ]);
  const point = { x: 0, y: 1 };
  const command = { busy: { value: false }, pending: { value: null }, submit: vi.fn() };
  const { root, app } = mountView(Palette, () => ({
    node: { id: 9, owned_by_me: true, status: 'active' }, map: { items: [], cells: [{ ...point, state: 'open' }] },
    selection: [point], session: 1, revision: 1, writable: true, command,
  }));
  const tab = (label: string) => findView(root, n => n.props['aria-label'] === label)!;
  const button = (name: string) => findView(root, n => n.tag === 'button' && viewText(n).includes(name));
  try {
    await vi.advanceTimersByTimeAsync(125);
    expect(button('Старый ответ')).toBeDefined();
    tab('Оборудование').props.onClick(); await flushView();
    expect(button('Кровать')).toBeUndefined();
    expect(button('Старый ответ')).toBeUndefined();
    button('Верстак')!.props.onClick(); await flushView();
    expect(button('Разместить')!.props.disabled).toBe(false);
    expect(findView(button('Наковальня')!, n => n.props.class?.includes('art-workshop'))).toBeDefined();
    expect(viewText(button('Наковальня')!)).toContain('×0');
    button('Наковальня')!.props.onClick(); await flushView();
    expect(button('Разместить')!.props.disabled).toBe(true);
    tab('Обстановка').props.onClick(); await flushView();
    expect(button('Кровать')).toBeDefined();
    expect(button('Наковальня')).toBeUndefined();
    expect(button('Разместить')).toBeUndefined();
    tab('Растения').props.onClick(); await flushView();
    expect(button('Семена')).toBeDefined();
    expect(button('Кровать')).toBeUndefined();
    expect(api.previewTransfer).not.toHaveBeenCalled();
    expect(command.submit).not.toHaveBeenCalled();
  } finally { app.unmount(); vi.useRealTimers(); }
});
