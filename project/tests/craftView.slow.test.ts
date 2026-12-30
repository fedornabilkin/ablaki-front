// @module-tag slow
// Broad component/rendering checks: use test:slow or test:full.
import { createSSRApp } from 'vue';
import { createRouter, createMemoryHistory } from 'vue-router';
import { renderToString } from '@vue/server-renderer';
import { setup as setupSsrStyles } from '@css-render/vue3-ssr';
import { describe, expect, it } from 'vitest';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { createRequire } from 'node:module';
import CraftRecipeDetail from '../src/components/pages/craft/CraftRecipeDetail.vue';
import CraftRoadmap from '../src/components/pages/craft/CraftRoadmap.vue';
import CraftInventory from '../src/components/pages/craft/CraftInventory.vue';
import type { CraftState } from '../src/services/api/classicCraft';
// The server renderer uses Font Awesome's CommonJS entry, separate from Vite's browser library.
const require = createRequire(import.meta.url);
require('@fortawesome/fontawesome-svg-core').library.add(require('@fortawesome/free-solid-svg-icons').fas);
const state: CraftState = {
  items: [1, 2].map(id => ({id, code: `item-${id}`, name: id === 1 ? 'Бревно' : 'Доска', description: '', category_id: 1, kind: 'material', rarity: 'common', icon: 'cube', stack_size: 100, destroyable: 1, active: 1, use_xp: 0, gather_quantity: 0})),
  recipes: [{id: 1, code: 'plank', name: 'Создать: Доска', description: '', category_id: 1, item_id: 2, station_id: null, output_quantity: 2, cost_credits: 5, experience: 10, min_level: 1, crafted: 0, ingredients: [{item_id: 1, quantity: 2}], tools: [], requires: [], locked_reasons: []}],
  categories: [{id: 1, name: 'Дерево', code: 'wood', description: 'Обработка дерева'}], stations: [], skills: [], inventory: [{item_id: 1, quantity: 4}], inventory_slots: [{id: 10, item_id: 1, quantity: 4}], credit: 0, charge_credits: false, starter_available: false, gather_available: true, slot_limit: 100, slots_used: 1,
};
async function detail(value: CraftState) {
  const app = createSSRApp(CraftRecipeDetail, {state: value, recipe: value.recipes[0], busy: false, blocked: false, craftHref: '/world/workspace/42'});
  const router = createRouter({history: createMemoryHistory(), routes: [{path: '/:pathMatch(.*)*', component: {template: '<div />'}}]});
  app.use(router); await router.push('/world/workspace/map?node=42'); await router.isReady();
  app.component('font-awesome-icon', FontAwesomeIcon);
  setupSsrStyles(app);
  return renderToString(app);
}
describe('craft view with server state', () => {
  it('offers distinct bag layouts with the same artwork and no change of inventory', async () => {
    const inventory = { ...state, items: state.items.map(i => ({ ...i, code: 'classic-log' })) };
    for (const demoLayout of [1, 2, 3] as const) {
      const app = createSSRApp(CraftInventory, {state: inventory, blocked: false, demoLayout});
      app.component('font-awesome-icon', FontAwesomeIcon);
      setupSsrStyles(app);
      const html = await renderToString(app);
      expect(html).toContain('art-materials');
      expect(html).toContain('Бревно: 4 шт.');
      expect(html).toContain('Категории вещей');
      expect(html.includes('class="bag-groups"')).toBe(demoLayout === 2);
      expect(html).not.toContain('Свободные слоты');
      expect(html).not.toContain('Все предметы');
      expect(html).toContain('aria-label="Поиск в рюкзаке"');
      expect(html).toContain('aria-valuetext="Занято ячеек: 1 из 20"');
      expect(html.includes('Описание предмета и сундук')).toBe(demoLayout === 3);
      expect(html.match(/role="listitem"/g)).toHaveLength(20);
      expect(html.match(/class="empty-slot"/g)).toHaveLength(19);
    }
    expect(inventory.inventory_slots).toEqual([{id: 10, item_id: 1, quantity: 4}]);
  });
  it('renders separate real stacks and all empty cells without per-item delete buttons', async () => {
    const inventory = {...state, inventory: [{item_id: 1, quantity: 104}], inventory_slots: [{id: 10, item_id: 1, quantity: 100}, {id: 11, item_id: 1, quantity: 4}], slots_used: 2};
    const app = createSSRApp(CraftInventory, {state: inventory, blocked: false});
    app.component('font-awesome-icon', FontAwesomeIcon);
    setupSsrStyles(app);
    const html = await renderToString(app);
    expect(html.match(/role="listitem"/g)).toHaveLength(50);
    expect(html).toContain('Бревно: 100 шт.'); expect(html).toContain('Бревно: 4 шт.');
    expect(html.match(/class="empty-slot"/g)).toHaveLength(48);
    expect(html).not.toContain('title="Корзина"');
    expect(html).not.toContain('Перетащите сюда'); expect(html).not.toContain('discard-button');
  });
  it('keeps all 100 occupied slots accessible', async () => {
    const inventory_slots = Array.from({length: 100}, (_, index) => ({id: index + 1, item_id: 1, quantity: index + 1}));
    const app = createSSRApp(CraftInventory, {state: {...state, inventory_slots, slots_used: 100}, blocked: false});
    app.component('font-awesome-icon', FontAwesomeIcon); setupSsrStyles(app);
    const html = await renderToString(app);
    expect(html.match(/role="listitem"/g)).toHaveLength(50);
    expect(html).toContain('Бревно: 100 шт.');
    expect(html.match(/aria-label="Бревно: \d+ шт\.[^"]*"/g)).toHaveLength(100);
    expect(html).not.toContain('class="empty-slot"');
  });
  it('links to manufacturing in the selected campsite from the recipe catalog', async () => {
    const html = await detail(state);
    const create = (html: string) => html.match(/<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?Создать(?:(?!<\/button>)[\s\S])*?<\/button>/)?.[0];
    expect(create(html)).toBeUndefined();
    expect(html).toContain('href="/world/workspace/42?recipe_id=1"');
    expect(html).toContain('Изготовить предмет');
    expect(html).toContain('Без списания кредитов');
  });
  it('shows ingredient shortages and preserves the campsite in recipe links', async () => {
    const html = await detail({...state, inventory: []});
    expect(html).toContain('aria-label="Не хватает ресурса"');
    expect(html).toContain('Не хватает ресурсов');
    expect(html).toContain('href="/world/workspace/map?node=42&amp;item=1"');
    expect(html).toContain('type="number"');
    expect(html).toContain('min="1"');
    expect(html).toContain('max="100"');
    expect(html).toContain('step="1"');
    expect(html).toContain('Изготовить предмет');
  });
  it('renders actual recipe nodes with keyboard instructions and no scale toolbar', async () => {
    const app = createSSRApp(CraftRoadmap, {state, selected: 1, category: null, topInset: 200, rightInset: 350});
    setupSsrStyles(app);
    app.component('font-awesome-icon', FontAwesomeIcon);
    const html = await renderToString(app);
    expect(html).toContain('Доска'); expect(html).toContain('рецепта');
    expect(html).toContain('aria-pressed="true"'); expect(html).not.toContain('К выбранному');
  });
  it('renders equipment icons with missing equipment marked', async () => {
    const value = {...state, recipes: [{...state.recipes[0], tools: [1, 2], station_id: 3}], stations: [{id: 3, name: 'Верстак', item_id: 2}]};
    const app = createSSRApp(CraftRoadmap, {state: value, selected: 1, category: null, topInset: 150, rightInset: 350});
    setupSsrStyles(app);
    app.component('font-awesome-icon', FontAwesomeIcon);
    const html = await renderToString(app);
    expect(html).toContain('Инструмент: Бревно — доступно');
    expect(html).toContain('Инструмент: Доска — отсутствует');
    expect(html).toContain('Станция: Верстак — отсутствует');
    expect(html.match(/class="(?=[^"]*\bequipment-badge\b)(?=[^"]*\bmissing\b)[^"]*"/g)).toHaveLength(2);
  });
});
