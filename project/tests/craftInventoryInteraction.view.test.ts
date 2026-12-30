import { createRenderer, h, nextTick, ref, ssrContextKey } from 'vue';
import { clientView, findView, mountView, viewText } from './helpers/clientView';
import { describe, expect, it, vi } from 'vitest';
import CraftInventory from '../src/components/pages/craft/CraftInventory.vue';
import CraftSlotGrid from '../src/components/pages/craft/CraftSlotGrid.vue';
import type { CraftState } from '../src/services/api/classicCraft';
clientView(CraftSlotGrid, 'components/pages/craft/CraftSlotGrid.vue');
const ClientInventory = clientView({...CraftInventory}, 'components/pages/craft/CraftInventory.vue');
vi.mock('naive-ui', async () => {
  const {h} = await import('vue');
  return {
    NPopover: {inheritAttrs: false, setup: (_: unknown, {slots}: any) => () => slots.trigger?.()},
    NButton: {setup: (_: unknown, {slots, attrs}: any) => () => h('button', attrs, slots.default?.())},
    NInputNumber: {setup: (_: unknown, {attrs}: any) => () => h('input', attrs)},
    NModal: {props: ['show', 'positiveButtonProps'], setup: (props: any, {attrs, slots}: any) => () => props.show ? h('section', {'data-confirm': true}, [slots.default?.(), h('button', {'data-confirm-button': true, onClick: attrs.onPositiveClick}, 'confirm')]) : null},
  };
});
interface ElementNode { tag: string; props: Record<string, any>; children: ElementNode[]; parent: ElementNode | null; text?: string; setPointerCapture: () => void; getBoundingClientRect: () => {left: number; right: number; top: number; bottom: number} }
function element(tag: string): ElementNode { return {tag, props: {}, children: [], parent: null, setPointerCapture() {}, getBoundingClientRect: () => ({left: 300, right: 420, top: 600, bottom: 690})}; }
const renderer = createRenderer<ElementNode, ElementNode>({
  createElement: element, createText: text => ({...element('#text'), text}), createComment: () => element('#comment'),
  setText: (node, text) => { node.text = text; }, setElementText: (node, text) => { node.text = text; node.children = []; },
  patchProp: (node, key, _prev, value) => { node.props[key] = value; }, parentNode: node => node.parent,
  nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  insert: (node, parent, anchor) => { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; if (index < 0) parent.children.push(node); else parent.children.splice(index, 0, node); },
  remove: node => { node.parent?.children.splice(node.parent.children.indexOf(node), 1); node.parent = null; },
});
function find(node: ElementNode, predicate: (node: ElementNode) => boolean): ElementNode | undefined {
  if (predicate(node)) return node;
  for (const child of node.children) { const found = find(child, predicate); if (found) return found; }
}
function slotCell(node: ElementNode): ElementNode {
  for (let cell: ElementNode | null = node; cell; cell = cell.parent) {
    if (cell.props.role === 'listitem') return cell;
  }
  throw new Error('Missing physical slot');
}
function mount(targetQuantity = 100, change?: (state: CraftState) => void) {
  const state: CraftState = {items: [{id: 5, code: 'log', name: 'Log', description: '', category_id: 1, kind: 'material', rarity: 'common', icon: 'cube', stack_size: 100, destroyable: 1, active: 1, use_xp: 0, gather_quantity: 0}], inventory: [{item_id: 5, quantity: 103}], inventory_slots: [{id: 7, item_id: 5, quantity: 100}, {id: 8, item_id: 5, quantity: 3}], recipes: [], categories: [], stations: [], skills: [], credit: 0, charge_credits: false, starter_available: false, gather_available: false, slot_limit: 100, slots_used: 2};
  const command = vi.fn(), submit = vi.fn(), blocked = ref(false), root = element('root');
  state.inventory_slots[0].quantity = targetQuantity;
  change?.(state);
  const app = renderer.createApp({setup: () => () => h(ClientInventory, {state, blocked: blocked.value, onCommand: command, onSubmit: submit})});
  app.provide(ssrContextKey, {modules: new Set()});
  app.component('font-awesome-icon', {render: () => h('i')});
  app.mount(root);
  const slot = find(root, node => node.props['aria-label'] === 'Log: 3 шт.')!;
  const pointer = (x: number, y: number) => ({button: 0, pointerId: 1, clientX: x, clientY: y, currentTarget: slot});
  return {root, slot, app, command, submit, state, blocked, pointer};
}
describe('inventory drag and drop', () => {
  it('repairs the selected chest only when its server requirements allow it', async () => {
    for (const reasons of [[], ['Не хватает: Saw']]) {
      const view = mount(90, state => {
        state.items.push({...state.items[0], id: 6, code: 'chest', name: 'Chest', storage_kind: 'chest', stack_size: 1});
        state.inventory_slots.push({id: 9, item_id: 6, quantity: 1, position: 3});
        state.containers = [{id: 9, capacity: 10, durability: 0, max_durability: 100, slots: [], repair: {restore: 100, materials: [{item_id: 5, quantity: 4, have: reasons.length ? 0 : 90, available: !reasons.length}], tools: [{item_id: 5, durability: 98, max_durability: 100, available: !reasons.length}], station: {id: 1, item_id: 5, name: 'Workbench', durability: 97, max_durability: 100, available: !reasons.length}, reasons}}];
      });
      find(view.root, n => n.props['aria-label'] === 'Chest: 1 шт.')!.props.onClick({detail: 1}); await nextTick();
      const details = find(view.root, n => n.tag === 'details')!;
      const button = find(details, n => n.tag === 'button')!;
      const list = find(details, n => n.tag === 'ul')!;
      const entries = list.children.filter(n => n.tag === 'li');
      expect(entries).toHaveLength(3);
      expect(entries.every(n => String(n.props.class).includes('missing') === !!reasons.length)).toBe(true);
      expect(button.props.disabled).toBe(!!reasons.length);
      button.props.onClick();
      if (reasons.length) expect(view.submit).not.toHaveBeenCalled();
      else expect(view.submit).toHaveBeenCalledExactlyOnceWith({action: 'repair', id: 6, slot_id: 9, quantity: 1});
      view.submit.mockClear(); view.blocked.value = true; await nextTick();
      button.props.onClick(); expect(view.submit).not.toHaveBeenCalled();
      view.app.unmount();
    }
  });
  it('highlights matching items, exposes the selected chest and transfers back with the keyboard controls', async () => {
    const view = mount(90, state => {
      state.items.push({...state.items[0], id: 6, code: 'chest', name: 'Chest', storage_kind: 'chest', stack_size: 1});
      state.inventory_slots.push({id: 9, item_id: 6, quantity: 1, position: 3});
      state.containers = [{id: 9, capacity: 10, durability: 0, max_durability: 100, slots: [{id: 10, item_id: 5, quantity: 2, position: 1}]}];
    });
    view.slot.props.onClick({detail: 1}); await nextTick();
    const matching = find(view.root, n => n.props['aria-label'] === 'Log: 90 шт.')!;
    expect(slotCell(matching).props.class).toContain('matching');
    find(view.root, n => n.props['aria-label'] === 'Chest: 1 шт.')!.props.onClick({detail: 1}); await nextTick();
    const contents = find(view.root, n => n.props['aria-label'] === 'Содержимое сундука')!;
    expect(contents).toBeTruthy();
    find(contents, n => n.props['aria-label'] === 'Log: 2 шт.')!.props.onClick({detail: 1}); await nextTick();
    const backpack = find(view.root, n => n.props['aria-label'] === 'Инвентарь')!;
    find(backpack, n => n.props['aria-label'] === 'Пустой слот 4')!.props.onClick();
    expect(view.submit).toHaveBeenCalledExactlyOnceWith({action: 'transfer', id: 5, quantity: 2, slot_id: 10, container_id: 0, position: 4});
    view.app.unmount();
  });
  it('quotes the configured price and requires confirmation for permanent slot purchases', async () => {
    const view = mount(90, state => { state.credit = 100; state.permanent_slots = 20; state.active_slots = 20; state.inventory_settings = {slot_price: 10, elixir_slots: 5, elixir_days: 7, chest_slots: 10, chest_durability: 100, chest_wear: 1}; });
    find(view.root, n => n.props['aria-label'] === 'Открыть слот 21')!.props.onClick(); await nextTick();
    expect(view.submit).not.toHaveBeenCalled();
    find(view.root, n => !!n.props['data-confirm-button'])!.props.onClick();
    expect(view.submit).toHaveBeenCalledExactlyOnceWith({action: 'buy_slots', id: 0, quantity: 1, unit_price: 10, total_price: 10}); view.app.unmount();
  });
  it('submits the displayed increasing batch total and blocks an unaffordable batch', async () => {
    const view = mount(90, state => { state.credit = 80; state.permanent_slots = 22; state.active_slots = 22; state.slot_pricing = 'linear'; state.inventory_settings = {slot_price: 10, elixir_slots: 5, elixir_days: 7, chest_slots: 10, chest_durability: 100, chest_wear: 1}; });
    find(view.root, n => n.props['aria-label'] === 'Открыть слот 23')!.props.onClick(); await nextTick();
    const quantity = find(view.root, n => n.props['aria-label'] === 'Количество покупаемых слотов')!;
    quantity.props['onUpdate:value'](3); await nextTick();
    find(view.root, n => !!n.props['data-confirm-button'])!.props.onClick(); expect(view.submit).not.toHaveBeenCalled();
    quantity.props['onUpdate:value'](2); await nextTick();
    find(view.root, n => !!n.props['data-confirm-button'])!.props.onClick();
    expect(view.submit).toHaveBeenCalledExactlyOnceWith({action:'buy_slots', id:0, quantity:2, unit_price:30, total_price:70});
    view.app.unmount();
  });
  it('merges into a matching non-full stack by dragging', async () => {
    const view = mount(90);
    expect(find(view.root, node => node.props.title === 'Корзина')).toBeUndefined();
    const target = find(view.root, node => node.props['aria-label'] === 'Log: 90 шт.')!;
    slotCell(target).getBoundingClientRect = () => ({left: 100, right: 180, top: 200, bottom: 280});
    view.slot.props.onPointerdown(view.pointer(10, 10));
    view.slot.props.onPointermove(view.pointer(140, 240)); await nextTick();
    expect(slotCell(target).props.class).toContain('drop-target');
    view.slot.props.onPointerup(view.pointer(140, 240)); await nextTick();
    expect(view.submit).toHaveBeenCalledExactlyOnceWith({action: 'transfer', id: 5, quantity: 3, slot_id: 8, container_id: 0, position: 1});
    expect(find(view.root, n => !!n.props['data-confirm-button'])).toBeUndefined();
    view.app.unmount();
  });
  it('does not merge into a full stack', async () => {
    const view = mount();
    const target = find(view.root, node => node.props['aria-label'] === 'Log: 100 шт.')!;
    slotCell(target).getBoundingClientRect = () => ({left: 100, right: 180, top: 200, bottom: 280});
    view.slot.props.onPointerdown(view.pointer(10, 10));
    view.slot.props.onPointermove(view.pointer(140, 240));
    view.slot.props.onPointerup(view.pointer(140, 240));
    expect(view.command).not.toHaveBeenCalled(); view.app.unmount();
  });
  it('opens item details alongside the grid on a slot click', async () => {
    const view = mount();
    view.slot.props.onClick({detail: 1}); await nextTick();
    const details = find(view.root, node => node.tag === 'aside');
    expect(details?.tag).toBe('aside');
    expect(details?.parent).toBe(find(view.root, node => node.props.class === 'craft-inventory'));
    expect(view.command).not.toHaveBeenCalled(); view.app.unmount();
  });
  it('does not delete on drop outside inventory slots, pointer cancellation, or while blocked', async () => {
    const view = mount();
    view.slot.props.onPointerdown(view.pointer(10, 10)); view.slot.props.onPointermove(view.pointer(50, 50)); view.slot.props.onPointerup(view.pointer(50, 50));
    view.slot.props.onPointerdown(view.pointer(10, 10)); view.slot.props.onPointermove(view.pointer(350, 650)); view.slot.props.onPointercancel(); view.slot.props.onPointerup(view.pointer(350, 650));
    view.blocked.value = true; await nextTick();
    view.slot.props.onPointerdown(view.pointer(10, 10)); view.slot.props.onPointermove(view.pointer(350, 650)); view.slot.props.onPointerup(view.pointer(350, 650));
    await nextTick();
    expect(find(view.root, n => !!n.props['data-confirm-button'])).toBeUndefined();
    expect(view.command).not.toHaveBeenCalled(); view.app.unmount();
  });
});

describe('backpack search and categories', () => {
  it('keeps real free slots and capacity while toggling a category and searching', async () => {
    const input = {
      items: [
        {id: 5, code: 'classic-log', name: 'Бревно', category_id: 1},
        {id: 6, code: 'classic-space-elixir', name: 'Эликсир', category_id: 2},
      ],
      categories: [{id: 1, name: 'Деревообработка'}, {id: 2, name: 'Алхимия'}],
      inventory_slots: [{id: 42, item_id: 5, position: 1, quantity: 8}, {id: 17, item_id: 6, position: 3, quantity: 1}],
      permanent_slots: 20, active_slots: 22, slots_used: 2, slots_expire_at: 2000000000,
    };
    const submit = vi.fn();
    vi.stubGlobal('document', { activeElement: null });
    const { root, app } = mountView(ClientInventory, () => ({ state: input, demoLayout: 1, blocked: false, onSubmit: submit }));
    const button = (title: string) => findView(root, n => n.props['aria-label'] === title);
    const toggle = () => button('Алхимия')!.props.onClick();
    const search = (text: string) => button('Поиск в рюкзаке')!.props['onUpdate:modelValue'](text);
    const check = () => {
      expect(button('Заполнение рюкзака')?.props).toMatchObject({ max: 22, value: 2 });
      expect(button('Пустой слот 1')).toBeUndefined();
      expect(button('Пустой слот 3')).toBeUndefined();
      expect(button('Пустой слот 2')).toBeDefined();
      expect(button('Пустой слот 22')).toBeDefined();
      expect(button('Пустой слот 23')).toBeUndefined();
    };
    try {
      expect(button('Все предметы')).toBeUndefined();
      expect(button('Свободные слоты')).toBeUndefined();
      check();
      button('Бревно: 8 шт.')!.props.onClick({detail: 1});
      await nextTick();
      toggle();
      await nextTick();
      check();
      expect(button('Бревно: 8 шт.')).toBeUndefined();
      expect(button('Эликсир: 1 шт.')).toBeDefined();
      expect(button('Алхимия')?.props['aria-pressed']).toBe(true);
      button('Пустой слот 2')!.props.onClick();
      expect(submit).not.toHaveBeenCalled();
      search(' БРЕВ ');
      await nextTick();
      expect(viewText(root)).toContain('Ничего не найдено');
      check();
      toggle();
      await nextTick();
      expect(button('Алхимия')?.props['aria-pressed']).toBe(false);
      expect(button('Эликсир: 1 шт.')).toBeUndefined();
      button('Бревно: 8 шт.')!.props.onClick({detail: 1});
      await nextTick();
      button('Пустой слот 22')!.props.onClick();
      expect(submit).toHaveBeenCalledExactlyOnceWith({action: 'transfer', id: 5, slot_id: 42, quantity: 8, container_id: 0, position: 22});
      search('');
      await nextTick();
      expect(button('Эликсир: 1 шт.')).toBeDefined();
      check();
    } finally { app.unmount(); vi.unstubAllGlobals(); }
  });
});
