import { h, reactive, type SetupContext } from 'vue';
import { expect, it, vi } from 'vitest';
import { findView, mountView, viewText, flushView } from './helpers/clientView';
import ItemCellContent from '../src/components/ItemCellContent.vue';
import WorldBuildTile from '../src/components/pages/world/WorldBuildTile.vue';
import { court, templateArt } from '../src/entities/world/mapArt';

vi.mock('naive-ui', () => ({
  NPopover: { setup: (_: unknown, { slots }: SetupContext) => () => h('aside', [slots.trigger?.(), slots.default?.()]) },
}));

it('separates help from the draggable action and clamps only the visible label', async () => {
  const name = 'Очень длинное название предмета без сокращений';
  const action = vi.fn(), drag = vi.fn(), state = reactive({ lines: 2, quantity: 0 as number | undefined });
  const { root, app } = mountView(ItemCellContent, () => ({
    as: 'button', name, code: 'classic-plank', ...state, onClick: action, onPointerdown: drag,
  }));
  try {
    const main = findView(root, n => n.tag === 'button')!;
    const label = findView(main, n => n.props.class === 'item-cell-name')!;
    const info = findView(root, n => n.props.class === 'item-info')!;
    expect(findView(main, n => n.tag === 'button' && n !== main)).toBeUndefined();
    expect(viewText(main)).toContain('×0');
    expect(viewText(label)).toBe(name);
    expect(info.props['aria-label']).toBe('Описание: ' + name);
    expect(label.props.style.WebkitLineClamp).toBe(2);
    const stopPropagation = vi.fn();
    info.props.onPointerdown({ stopPropagation });
    info.props.onClick({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(2);
    expect(action).not.toHaveBeenCalled();
    expect(drag).not.toHaveBeenCalled();
    state.lines = 1; state.quantity = undefined; await flushView();
    expect(label.props.style.WebkitLineClamp).toBe(1);
    expect(viewText(main)).not.toContain('×');
    state.lines = 0; state.quantity = 10000; await flushView();
    expect(label.props.style.WebkitLineClamp).toBeUndefined();
    expect(viewText(main)).toContain('×10000');
    main.props.onClick(); expect(action).toHaveBeenCalledOnce();
  } finally { app.unmount(); }
});

it('keeps exact stock and recipe requirements, including zero and large values', () => {
  const { root, app } = mountView(ItemCellContent, () => ({ name: 'Доска', quantity: 0, required: 10000 }));
  try {
    const amount = findView(root, n => n.props.class?.includes('item-amount'))!;
    expect(viewText(amount)).toBe('0 / 10000');
    expect(amount.props['aria-label']).toBe('Есть / нужно: 0 / 10000');
  } finally { app.unmount(); }
});

it('allows reading unavailable buildings, using only local atlas art or an icon', () => {
  expect(templateArt('mini-storage')).toEqual(court[0]);
  expect(templateArt('constructor')).toBeUndefined();
  expect(templateArt('https://example.invalid/a.png')).toBeUndefined();
  expect(templateArt()).toBeUndefined();
  const { root, app } = mountView(WorldBuildTile, () => ({
    item: { id: 2, map_kind: 'shelter', name: 'Шалаш', build_seconds: 12, available: false },
    reason: 'Не хватает досок', ready: false, disabled: true,
  }));
  try {
    expect(findView(root, n => n.props.class?.includes('build-tile catalog-tile'))!.props.disabled).toBe(true);
    expect(findView(root, n => n.tag === 'image')).toBeDefined();
    expect(findView(root, n => n.props['aria-label'] === 'Описание: Шалаш')!.props.disabled).toBeFalsy();
    expect(viewText(root)).toContain('Не хватает досок');
  } finally { app.unmount(); }
});
