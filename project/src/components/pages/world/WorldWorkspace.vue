<script setup lang="ts">
import ItemCellContent from '@/components/ItemCellContent.vue';
import WorldPanel from './WorldPanel.vue';
import WorldSectionHeading from './WorldSectionHeading.vue';
import WorldDisclosure from './WorldDisclosure.vue';
import WorldCatalogFilters from './WorldCatalogFilters.vue';
import WorldCatalogGrid from './WorldCatalogGrid.vue';
import WorldActionBar from './WorldActionBar.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { projectCraftTerms } from '@/entities/world/craftPreview';
import WorldPaymentSources from './WorldPaymentSources.vue';
import WorldQuotaNotice from './WorldQuotaNotice.vue';
import WorldCredits from './WorldCredits.vue';
import type { CraftResult, WorldCommandResult } from '@/entities/world/types';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { NAlert, NButton, NInputNumber, NSelect, NSpin } from 'naive-ui';
import WorldWorkspaceHero from './WorldWorkspaceHero.vue';
import WorldWorkspaceNav from './WorldWorkspaceNav.vue';
import { useWorldCommand, type WorldCommandRunner } from '@/hooks/useWorldCommand';
import { useWorldPresence } from '@/hooks/useWorldPresence';
import { worldError } from '@/services/api/world';
import { useCampsiteCraft } from '@/hooks/useCampsiteCraft';
import { loadWorkspace, previewWorkspace, type WorkspaceInput } from '@/services/api/worldWorkspace';
import type { DemoLayout } from '@/entities/world/demoScreens';
const route = useRoute(), router = useRouter(), auth = useStore();
const props = withDefaults(defineProps<{ demoLayout?: DemoLayout; tradeGrid?: boolean; embedded?: boolean; contextNodeId?: number; active?: boolean; revision?: number; command?: WorldCommandRunner }>(), { embedded: false, active: true });
const emit = defineEmits<{ changed: [] }>();
const actionTheme = computed(() => route.path.startsWith('/world/') ? worldActionButtonTheme : undefined);
const nodeId = computed(() => props.contextNodeId ?? Number(route.params.id ?? route.query.node));
const session = computed(() => Number(auth.state.auth.revision)), owner = computed(() => Number(auth.getters['auth/user']?.id ?? 0));
const craftHref = props.demoLayout ? computed(() => '/world') : useCampsiteCraft(session);
const state = shallowRef<Awaited<ReturnType<typeof loadWorkspace>> | null>(null), loading = ref(false), calculating = ref(false), error = ref(''), notice = ref('');
useWorldPresence(computed(() => !props.embedded && state.value?.writable && state.value.node_id === nodeId.value ? nodeId.value : null), session, { enter: false });
const recipe = ref<number | null>(null), quantity = ref<number | null>(1), sources = ref<number[]>([]), output = ref<number | null>(null), equipment = ref<Record<number, number | null>>({});
const search = ref('');
const category = ref('all'), availability = ref('all');
const categoryIcons: Record<string, string> = { 'Деревообработка': 'tree', 'Ткачество': 'shirt', 'Каменное дело': 'mountain', 'Кузнечное дело': 'hammer', 'Алхимия': 'flask', 'Огород': 'seedling' };
const showTrades = computed(() => props.tradeGrid || props.demoLayout === 2);
const categories = computed(() => [{value: 'all', label: 'Все группы', icon: 'cubes'}, ...[...new Set(state.value?.recipes.map(r => r.category ?? 'Прочее') ?? [])].map(name => ({value: name, label: name, icon: categoryIcons[name] || state.value?.recipes.find(r => (r.category ?? 'Прочее') === name)?.icon || 'cube'}))]);
const lastResult = ref<CraftResult | null>(null);
const useObjectBudget = ref(false);
const waitingForPreview = ref(false);
const calculation = shallowRef<(Awaited<ReturnType<typeof previewWorkspace>> & { input: WorkspaceInput }) | null>(null);
let generation = 0, previewGeneration = 0, disposed = false;
let previewTimer: ReturnType<typeof setTimeout> | undefined;
function completed(result: WorldCommandResult) {
  lastResult.value = result.craft_result ?? null;
  notice.value = lastResult.value ? 'Изготовление завершено.' : 'Предыдущее действие подтверждено. Можно продолжить изготовление.';
  void load(recipe.value ?? undefined);
  if (!props.command) { void auth.dispatch('auth/fetchData'); emit('changed'); }
}
// Embedded crafting shares the map's pending request and retry state.
const command = props.command ?? useWorldCommand(session, owner, completed, 'actions');
const { busy, pending, error: commandError } = command;
const blocked = computed(() => !props.active || busy.value || !!pending.value || loading.value || calculating.value || waitingForPreview.value || !state.value?.writable || (state.value?.quota && (quantity.value ?? 0) > state.value.quota.remaining));
const displayedTerms = computed(() => calculation.value && calculation.value.input.recipe_id === recipe.value
  ? projectCraftTerms(calculation.value.terms, calculation.value.input.quantity, quantity.value ?? 0) : null);
const selectedRecipe = computed(() => state.value?.recipes.find(r => r.id === recipe.value));
const parentRecipe = ref<number | null>(null);
const relatedActions = computed(() => {
  const ids = new Set((selectedRecipe.value?.materials ?? []).map(material => material.recipe_id).filter((id): id is number => !!id && id !== recipe.value));
  return [
    ...(parentRecipe.value && parentRecipe.value !== recipe.value ? [{ id: 'return', label: 'К исходному рецепту', icon: 'arrow-left', to: recipeLink(parentRecipe.value) }] : []),
    ...(state.value?.recipes.filter(entry => ids.has(entry.id)).slice(0, 4).map(entry => ({ id: String(entry.id), label: entry.name, icon: entry.icon || 'cube', to: recipeLink(entry.id) })) ?? []),
  ];
});
const storageOptions = computed(() => state.value?.storages.map(s => ({ label: `${s.name} №${s.id}`, value: s.id })) ?? []);
const outputOptions = computed(() => state.value?.storages.filter(s => s.output_allowed).map(s => ({ label: `${s.name} №${s.id}`, value: s.id })) ?? []);
const filteredRecipes = computed(() => state.value?.recipes.filter(r => r.name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())
  && (category.value === 'all' || (r.category ?? 'Прочее') === category.value)
  && (availability.value === 'all' || availability.value === 'ready' && r.available && !r.locked_reasons.length || availability.value === 'shortage' && !r.available && !r.locked_reasons.length || availability.value === 'locked' && r.locked_reasons.length)) ?? []);
const exposure: Record<string, string> = { outdoor: 'на улице', covered: 'под навесом', indoor: 'в помещении', carried: 'в рюкзаке' };
function invalidate(clear = false) { clearTimeout(previewTimer); previewGeneration++; if (clear) calculation.value = null; calculating.value = false; waitingForPreview.value = false; }
function schedulePreview() { invalidate(); if (!props.active || loading.value || disposed || selectedRecipe.value?.locked_reasons.length) return; waitingForPreview.value = true; previewTimer = setTimeout(() => { void preview(); }, 600); }
watch([quantity, sources, output, equipment, useObjectBudget], schedulePreview, { deep: true, flush: 'sync' });
async function load(selected?: number) {
  const current = ++generation; invalidate(true); error.value = ''; loading.value = true;
  if (!Number.isSafeInteger(nodeId.value) || nodeId.value < 1 || nodeId.value > 2147483647) { error.value = 'Некорректный адрес мастерской.'; loading.value = false; return; }
  try {
    const value = await loadWorkspace(nodeId.value, selected); if (disposed || generation !== current) return;
    state.value = value; recipe.value = value.recipe_id;
    sources.value = sources.value.filter(id => value.storages.some(s => s.id === id));
    if (!sources.value.length) sources.value = value.storages.slice(0, 20).map(s => s.id);
    if (!value.storages.some(s => s.id === output.value && s.output_allowed)) output.value = value.storages.find(s => s.kind === 'backpack' && s.output_allowed)?.id ?? value.storages.find(s => s.output_allowed)?.id ?? null;
    equipment.value = Object.fromEntries(value.equipment.map(e => [e.item_id, e.candidates.some(c => c.instance_id === equipment.value[e.item_id]) ? equipment.value[e.item_id] : e.candidates[0]?.instance_id ?? null]));
  } catch (cause) { if (generation === current && !disposed) { state.value = null; error.value = worldError(cause); } }
  finally { if (generation === current && !disposed) { loading.value = false; if (!error.value) schedulePreview(); } }
}
function materialRecipe(item: number) { return selectedRecipe.value?.materials?.find(material => material.item_id === item)?.recipe_id ?? null; }
function recipeLink(value: number) { return { path: route.path, query: { ...route.query, recipe_id: String(value) }, hash: props.embedded && !props.demoLayout ? '#craft' : route.hash }; }
function changeRecipe(value: number) { if (busy.value || loading.value) return; void router.push(recipeLink(value)); }
async function retryPending() {
  const context = nodeId.value, revision = session.value;
  const result = await command.retry();
  if (disposed || context !== nodeId.value || revision !== session.value) return;
  if (result && props.command && !disposed) completed(result);
  // A definitive rejection (for example an expired quote) clears the pending
  // request too. Recalculate the current recipe so the form does not stay blocked.
  if (!result && !pending.value && !disposed) await load(recipe.value ?? undefined);
}
async function preview() {
  waitingForPreview.value = false;
  if (!props.active || busy.value || pending.value || loading.value || !state.value?.writable || !recipe.value || !output.value || !Number.isSafeInteger(quantity.value) || !quantity.value || quantity.value < 1 || quantity.value > 100 || selectedRecipe.value?.locked_reasons.length) { calculation.value = null; return; }
  if (!sources.value.length || sources.value.length > 20 || state.value.equipment.some(e => !equipment.value[e.item_id])) { calculation.value = null; return; }
  const input: WorkspaceInput = { node_id: nodeId.value, recipe_id: recipe.value, quantity: quantity.value, source_storage_ids: [...sources.value], output_storage_id: output.value, equipment_instance_ids: state.value.equipment.map(e => equipment.value[e.item_id] as number).sort((a, b) => a - b) };
  if (useObjectBudget.value && displayedTerms.value?.price !== '0.0000') input.use_object_budget = true;
  const current = ++previewGeneration; calculating.value = true; error.value = '';
  try { const result = await previewWorkspace(input); if (!disposed && current === previewGeneration) calculation.value = { ...result, input }; }
  catch (cause) { if (!disposed && current === previewGeneration) { calculation.value = null; error.value = worldError(cause); } }
  finally { if (!disposed && current === previewGeneration) calculating.value = false; }
}
async function craft() {
  if (!calculation.value || blocked.value || calculation.value.terms.reasons.length) return;
  const shown = calculation.value, current = ++previewGeneration;
  const context = nodeId.value, revision = session.value;
  calculating.value = true; error.value = '';
  try {
    const fresh = await previewWorkspace(shown.input);
    if (disposed || current !== previewGeneration) return;
    calculation.value = { ...fresh, input: shown.input };
    if (JSON.stringify(fresh.terms) !== JSON.stringify(shown.terms)) { error.value = 'Условия изготовления изменились. Проверьте обновлённую стоимость и материалы.'; return; }
    const result = await command.submit('/workspace/craft', { ...shown.input }, fresh.quote);
    if (result && props.command && !disposed && context === nodeId.value && revision === session.value) completed(result);
  } catch (cause) { if (!disposed && current === previewGeneration) error.value = worldError(cause); }
  finally { if (!disposed && current === previewGeneration) calculating.value = false; }
}
watch([nodeId, session, owner], () => { state.value = null; sources.value = []; output.value = null; equipment.value = {}; recipe.value = null; search.value = ''; parentRecipe.value = null; }, { flush: 'sync' });
watch([nodeId, session, owner, () => route.query.recipe_id], () => {
  notice.value = ''; lastResult.value = null;
  const requested = Number(route.query.recipe_id);
  if (requested !== recipe.value && selectedRecipe.value?.materials?.some(material => material.recipe_id === requested)) parentRecipe.value = recipe.value;
  else if (requested !== parentRecipe.value) parentRecipe.value = null;
  void load(Number.isSafeInteger(requested) && requested > 0 ? requested : undefined);
}, { immediate: true, flush: 'sync' });
watch([() => props.active, () => props.revision], () => {
  if (!props.active) invalidate();
  else if (props.embedded && !loading.value && !calculating.value && !busy.value && !pending.value) void load(recipe.value ?? undefined);
});
onScopeDispose(() => { disposed = true; generation++; invalidate(); });
</script>
<template lang="pug">
.workspace(:class="[{'trade-grid': tradeGrid, 'workspace-embedded': embedded, container: !embedded}, demoLayout && 'forge forge-' + demoLayout]")
  world-workspace-hero(v-if="!embedded" :title="state ? `Изготовление: ${state.name}` : 'Изготовление в объекте'" :parent-to="`/world/nodes/${nodeId}`")
    router-link(v-if="!state && craftHref !== route.path" :to="{ path: craftHref, query: route.query }") Изготовление на своей стоянке
  .workspace-navigation(v-if="!embedded")
    world-workspace-nav(:node-id="nodeId" manufacturing)
  n-alert(closable v-if="commandError || error" type="error" role="alert") {{ commandError || error }}
  router-link(v-if="tradeGrid && error && !state" to="/world/workspace/catalog") Все рецепты
  n-alert(v-if="pending && !busy" type="info" role="status")
    p Предыдущее действие не подтверждено. Проверьте его результат, чтобы продолжить изготовление. Повтор использует тот же запрос и не дублирует результат.
    n-button(:theme-overrides="actionTheme" :loading="busy" @click="retryPending") Проверить предыдущее действие
  n-spin(v-if="loading && !state" aria-label="Загрузка мастерской")
  template(v-if="state")
    n-alert(closable v-if="!state.writable" type="info") Мастерская временно доступна только для просмотра.
    .forge-place(v-if="demoLayout")
      router-link(:to="'/world/atlas/' + nodeId")
        font-awesome-icon(icon="tent" aria-hidden="true")
        |  {{ state.name }}
      router-link.demo-tool(v-if="tradeGrid" :to="{ path:'/world/workspace/catalog', query:{ node:nodeId } }" title="Все рецепты" aria-label="Все рецепты")
        font-awesome-icon(icon="scroll")
      router-link.demo-tool(:to="{ path:'/world/workspace/map', query:{ node:nodeId } }" title="Карта рецептов" aria-label="Карта рецептов")
        font-awesome-icon(icon="map")
      router-link.demo-tool(:to="{ path:'/world/workspace/history', query:{ node:nodeId } }" title="История" aria-label="История")
        font-awesome-icon(icon="calendar-days")
    .workspace-layout
      world-panel.recipe-catalog(aria-label="Рецепты мастерской")
        .forge-filters(v-if="demoLayout")
          label
            font-awesome-icon(icon="search" aria-hidden="true")
            input(v-model="search" type="search" placeholder="Рецепт" aria-label="Поиск рецепта")
          select(v-if="!showTrades" v-model="category" aria-label="Ремесло")
            option(v-for="group in categories" :key="group.value" :value="group.value") {{ group.label }}
          button.demo-tool(type="button" aria-label="Только доступные" title="Только доступные" :aria-pressed="availability === 'ready'" @click="availability = availability === 'ready' ? 'all' : 'ready'")
            font-awesome-icon(icon="check")
        world-section-heading.recipe-heading(v-else title="Рецепты объекта" icon="scroll")
          world-help-hint(label="Как изготовить предмет")
            p Выберите рецепт. Материалы и оборудование подберутся автоматически. Проверьте расход ресурсов и нажмите «Изготовить».
        world-catalog-filters(v-if="!demoLayout" v-model:search="search" v-model:group="category" :ready="availability === 'ready'" @update:ready="availability = $event ? 'ready' : 'all'" :groups="categories" :count="filteredRecipes.length" :total="state.recipes.length")
        nav.trades(v-if="showTrades" aria-label="Ремёсла")
          button(v-for="group in categories" :key="group.value" type="button" :aria-pressed="group.value === category" @click="category = group.value")
            font-awesome-icon(:icon="group.icon" aria-hidden="true")
            | {{ tradeGrid && group.value === 'all' ? 'Все' : group.label }}
        world-catalog-grid.recipe-tiles(label="Рецепты объекта")
          .recipe-tile-wrap.catalog-tile-wrap(v-for="entry in filteredRecipes" :key="entry.id")
            item-cell-content.recipe-tile.catalog-tile(
              as="button" :name="entry.name" :description="entry.description" :code="entry.item_code" :icon="entry.icon"
              :quantity="entry.quantity" count-label="За партию"
              :info-label="entry.locked_reasons.length ? 'Как открыть ' + entry.name : undefined" type="button"
              :class="{ selected: recipe === entry.id, ready: entry.available && !entry.locked_reasons.length, shortage: !entry.available && !entry.locked_reasons.length, locked: entry.locked_reasons.length }"
              :aria-pressed="recipe === entry.id" :disabled="busy || loading" @click="changeRecipe(entry.id)"
            )
              template(#info)
                strong(v-if="entry.locked_reasons.length") Как открыть изготовление
                p(v-for="reason in entry.locked_reasons" :key="reason") {{ reason }}
                p(v-if="entry.locked_reasons.length") Выполните указанные условия и обновите мастерскую.
                p(v-for="material in entry.materials" :key="material.item_id" :class="{ missing: !material.available }") {{ material.name }} · {{ material.have }} / {{ material.quantity }}
              small.recipe-yield(v-if="demoLayout")
                font-awesome-icon(:icon="entry.locked_reasons.length ? 'lock' : entry.available ? 'check' : 'exclamation-circle'" :aria-label="entry.locked_reasons.length ? 'Закрыт' : entry.available ? 'Доступен' : 'Не хватает ресурсов'" role="img")
              span.recipe-ingredients(v-if="!demoLayout && entry.materials?.length")
                span(v-for="material in entry.materials" :key="material.item_id" :class="{ missing: !material.available }") {{ material.name }} × {{ material.quantity }}
              span(v-if="!demoLayout && entry.locked_reasons.length")
                font-awesome-icon(icon="lock" aria-hidden="true")
                |  Закрыто
              span(v-else-if="!demoLayout && !entry.available") Не хватает ресурсов
        p(v-if="!filteredRecipes.length") Рецептов по этому запросу нет.
      world-panel.craft-command(as="aside" aria-label="Изготовление выбранного предмета" aria-live="polite")
        details.quota-details(v-if="demoLayout && state.quota && state.quota.remaining >= (quantity ?? 1)")
          summary
            font-awesome-icon(icon="clock" aria-hidden="true")
            |  За час · {{ state.quota.remaining }} / {{ state.quota.maximum }}
          world-quota-notice(:quota="state.quota" :requested="quantity ?? 1" :server-time="state.server_time")
        world-quota-notice(v-else-if="state.quota" :quota="state.quota" :requested="quantity ?? 1" :server-time="state.server_time")
        template(v-if="selectedRecipe")
          .selected-heading
            .product
              item-cell-content(
                :code="selectedRecipe.item_code" :icon="selectedRecipe.icon" :name="selectedRecipe.name" :description="selectedRecipe.description"
                :quantity="selectedRecipe.quantity" count-label="За партию" :lines="0" role="heading"
                aria-level="2"
              )
                template(#info)
                  p(v-for="material in selectedRecipe.materials" :key="material.item_id") {{ material.name }} · {{ material.have }} / {{ material.quantity }}
            n-input-number.batch-count(v-model:value="quantity" :min="1" :max="100" :precision="0" :disabled="busy || loading" aria-label="Количество партий")
              template(v-if="demoLayout" #minus-icon)
                span(role="img" aria-label="Уменьшить количество партий") −
              template(v-if="demoLayout" #add-icon)
                span(role="img" aria-label="Увеличить количество партий") +
          world-payment-sources(v-model:checked="useObjectBudget" :mode="state.object_budget_payment ? 'budget-choice' : 'personal'" :price="displayedTerms?.price" :disabled="busy || Boolean(pending)")
          template(v-if="displayedTerms")
            .material-tiles
              item-cell-content.material-tile(
                v-for="material in displayedTerms.materials" :key="material.item_id"
                :class="{ missing: !material.available }" :name="material.name"
                :description="selectedRecipe.materials?.find(m => m.item_id === material.item_id)?.description"
                :code="selectedRecipe.materials?.find(m => m.item_id === material.item_id)?.item_code"
                icon="cubes" :quantity="material.have" :required="material.quantity"
              )
                template(#info)
                  p {{ material.available ? 'Материалов достаточно' : 'Не хватает материалов' }}
                router-link(v-if="materialRecipe(material.item_id) && materialRecipe(material.item_id) !== recipe" :to="recipeLink(Number(materialRecipe(material.item_id)))") Изготовить
            p.craft-summary
              span(:class="{ missing: !displayedTerms.output.fits }" :title="displayedTerms.output.name") ×{{ displayedTerms.output.quantity }}
              span
                font-awesome-icon(icon="star" aria-hidden="true")
                |  +{{ displayedTerms.experience }} XP
              span {{ state.storages.find(s => s.id === output)?.name }}
            p.missing(v-for="reason in (calculating || waitingForPreview ? [] : displayedTerms.reasons)" :key="reason") {{ reason }}
          template(v-else)
            .material-tiles(v-if="selectedRecipe.materials?.length")
              item-cell-content.material-tile(
                v-for="material in selectedRecipe.materials" :key="material.item_id"
                :class="{ missing: !material.available }" :name="material.name" :description="material.description" :code="material.item_code"
                icon="cubes" :quantity="material.have" :required="material.quantity * (quantity ?? 1)"
              )
                template(#info)
                  p {{ material.available ? 'Материалов достаточно' : 'Не хватает материалов' }}
                router-link(v-if="material.recipe_id && material.recipe_id !== recipe" :to="recipeLink(material.recipe_id)") Изготовить
            p.missing(v-for="reason in Array.from(new Set([...selectedRecipe.locked_reasons, ...selectedRecipe.availability_reasons]))" :key="reason") {{ reason }}
            p(v-if="!sources.length || !output") Выберите хранилища в настройках ниже.
          .material-tiles(v-if="state.equipment.length" aria-label="Оборудование")
            item-cell-content.material-tile(
              v-for="role in state.equipment" :key="role.item_id" :class="{ missing: !equipment[role.item_id] }"
              :name="role.name" :description="role.description" :code="role.item_code" :icon="role.is_station ? 'industry' : 'wrench'"
              :quantity="role.candidates.length" count-label="Доступно"
            )
              template(#info)
                p {{ role.is_station ? 'Станция' : 'Инструмент' }}
                p(v-for="tool in role.candidates" :key="tool.instance_id") Прочность {{ tool.durability }}/{{ tool.max_durability }} · {{ exposure[tool.exposure_class] }}
              small {{ !equipment[role.item_id] ? 'Недоступно' : role.is_station ? 'Станция' : 'Инструмент' }}
          n-button(v-if="pending" :theme-overrides="actionTheme" type="primary" :loading="busy" :disabled="busy || loading" @click="retryPending") Проверить предыдущее действие
          n-button(v-else :theme-overrides="actionTheme" type="primary" :loading="busy || calculating || waitingForPreview || loading" :disabled="blocked || !calculation || Boolean(calculation.terms.reasons.length)" @click="craft")
            template(#icon)
              font-awesome-icon(icon="hammer" aria-hidden="true")
            | {{ displayedTerms ? 'Изготовить' : calculating || waitingForPreview || loading ? 'Рассчитываем…' : 'Изготовление недоступно' }}
            world-credits(v-if="displayedTerms" :value="displayedTerms.price" cost)
          n-alert.craft-result(v-if="notice" type="success" role="status")
            strong {{ notice }}
            template(v-if="lastResult")
              p Получено: {{ lastResult.output.name }} × {{ lastResult.output.quantity }}
              p Затрачено: {{ lastResult.materials.map(material => `${material.name} × ${material.quantity}`).join(', ') || 'без материалов' }}
              p(v-if="lastResult.price !== '0.0000'") Кредиты: #[world-credits(:value="lastResult.price")]
              p Опыт: +{{ lastResult.experience }} XP
          n-button(:theme-overrides="actionTheme" v-if="error && !calculation" :disabled="blocked" @click="preview") Повторить расчёт
          world-disclosure.craft-settings(label="Материалы и оборудование" icon="toolbox")
            label Источники материалов — по порядку
              n-select(v-model:value="sources" :options="storageOptions" multiple :disabled="busy || loading" placeholder="До 20 хранилищ")
            label Куда положить результат
              n-select(v-model:value="output" :options="outputOptions" :disabled="busy || loading")
            label(v-for="role in state.equipment" :key="role.item_id") {{ role.is_station ? 'Станция' : 'Инструмент' }}: {{ role.name }}
              n-select(v-model:value="equipment[role.item_id]" :options="role.candidates.map(c => ({ label: `Прочность ${c.durability}/${c.max_durability} · ${exposure[c.exposure_class]}`, value: c.instance_id }))" :disabled="busy || loading" placeholder="Нет доступного экземпляра")
            p(v-for="unit in displayedTerms?.equipment ?? []" :key="unit.instance_id") Износ за работу: {{ unit.wear }} · прочность {{ unit.durability }}/{{ unit.max_durability }}
            router-link(:to="`/world/nodes/${nodeId}#workshop`") Разместить вещи и оборудование →
        p(v-else) Выберите рецепт для изготовления.
      world-action-bar.recipe-shortcuts(v-if="relatedActions.length && !busy && !pending && !loading" label="Связанные рецепты" :items="relatedActions")
</template>
<style scoped>
.workspace { display: grid; gap: var(--gutter); max-width: 1320px; padding-block: var(--gutter) 3rem; }
.workspace.workspace-embedded { padding-block: 0; }
.workspace-navigation { min-width: 0; padding: .25rem; border-bottom: 1px solid var(--border); }
.workspace-layout { display: grid; gap: .75rem; align-items: start; min-width: 0; }
.workspace .recipe-catalog, .workspace .craft-command { display: grid; gap: .75rem; padding: .85rem; border-radius: 0; border-inline: 0; }
.recipe-catalog { grid-row: 3; }
.craft-command { grid-row: 1; background: linear-gradient(145deg, var(--primary-soft), var(--bg-surface) 40%); }
.recipe-shortcuts { grid-row: 2; padding-inline: .75rem; }
.recipe-ingredients { display: grid; gap: .15rem; }
.recipe-ingredients .missing { color: #e6a0a8; }
.craft-command p { margin: 0; }
.selected-heading { display: flex; align-items: center; gap: .6rem; }
.product { flex:1; min-width:0; }
.product :deep(.item-card) { max-width:13rem; margin-inline:auto; }
.product :deep(.item-cell-name) { font-size:1rem; }
.selected-heading .batch-count { width: 6.5rem; flex: 0 0 6.5rem; }
.material-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 27rem; gap: .6rem; }
:deep(.material-tile) { display: grid; grid-template-columns:minmax(0,1fr); justify-items:center; text-align:center; align-content:start; min-width: 0; gap: .35rem .5rem; padding: .75rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--bg-surface); font-size: .8125rem; }
:deep(.material-tile.missing) { border-color: #d5677155; background: linear-gradient(145deg, #d5677118, transparent); }
:deep(.material-tile) > a { grid-column: 1 / -1; min-height: 2rem; display: inline-flex; align-items: center; }
.workspace label { display: grid; gap: .4rem; font-size: .875rem; }
.craft-summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: .5rem .75rem; font-size: .875rem; color: var(--text-muted); }
.craft-summary > span:last-child { overflow-wrap: anywhere; }
.missing { color: #e6a0a8; font-weight: 500; }
.craft-command > .n-button { justify-self: start; max-width: 100%; min-height: 2.75rem; }
.craft-result p { margin-top: .35rem; }.craft-command :deep(.world-credits) { margin-left: .5rem; }
@media(min-width: 48rem) {
  .workspace-layout { grid-template-columns: minmax(0, 1.65fr) minmax(18rem, 1fr); gap: .75rem 1rem; }
  .workspace .recipe-catalog, .workspace .craft-command { border: 1px solid var(--border); border-radius: .65rem; }
  .recipe-catalog { grid-column: 2; grid-row: 1 / 3; }
  .craft-command { grid-column: 1; grid-row: 1; }
  .recipe-shortcuts { grid-column: 1; grid-row: 2; padding-inline: 0; }
}
</style>
<style scoped>
.forge,.forge .workspace-layout { gap:.6rem; min-width:0; }
.forge .recipe-catalog,.forge .craft-command { min-width:0; border:1px solid var(--thin); background:var(--card); padding:.65rem; border-radius:1rem; gap:.55rem; }
.forge-place,.forge-filters,.forge-filters label,.forge .recipe-yield { display:flex; align-items:center; gap:.45rem; }
.forge-place a:first-child { margin-right:auto; min-width:0; color:var(--ink); font-weight:650; }
.forge-filters label,.forge-filters select { flex:1; min-width:0; min-height:44px; padding:.45rem; background:#0002; border:1px solid var(--thin); border-radius:.6rem; font-size:.8rem; }
.forge-filters select option { background:#151518; }
.forge-filters input { width:100%; min-width:0; font-size:1rem; background:none; border:none; color:inherit; }
.forge-filters [aria-pressed=true] { border-color:var(--good); color:var(--good); }
.forge .recipe-tiles { grid-template-columns:repeat(auto-fill,minmax(5.35rem,1fr)); max-height:32svh; gap:.35rem; }
.forge .quota-details summary { color:var(--muted); font-size:.8rem; line-height:2.4rem; cursor:pointer; }
.forge .selected-heading { order:-1; }
.forge .recipe-tile-wrap { max-width:none; }
.forge .recipe-tiles :deep(.recipe-tile) { position:relative; min-height:5.25rem; padding:.5rem; gap:.35rem; border-radius:.7rem; }
.forge .recipe-tiles :deep(.recipe-tile.selected) { background:var(--wash); border-color:var(--ink); box-shadow:inset 0 0 0 1px var(--ink); }
:deep(.ready) .recipe-yield svg { color:var(--good); }
:deep(.shortage) .recipe-yield svg { color:#ffa697; }
.forge .recipe-yield { position:absolute; left:.32rem; top:.35rem; pointer-events:none; }
.forge :deep(.material-tile) { padding:.5rem; gap:.3rem; }
.forge .craft-command > .n-button { min-height:44px; }
.trades { display:flex; gap:.35rem; min-width:0; overflow:auto; scrollbar-width:thin; }
.trades button { flex:none; min-width:5rem; border-radius:.6rem; display:grid; justify-items:center; align-content:center; text-align:center; gap:.35rem; overflow-wrap:anywhere; hyphens:auto; padding:.35rem .7rem; color:inherit; font-size:.75rem; background:var(--card); border:1px solid var(--thin); min-height:54px; cursor:pointer; }
.trades button[aria-pressed=true] { border-color:var(--edge); color:var(--ink); background:var(--wash); }
.forge .recipe-catalog { grid-template-columns:minmax(0,1fr); }
.trade-grid .trades { scroll-snap-type:x proximity; padding:2px; }
.trade-grid .trades button { min-height:44px; scroll-snap-align:start; }
@media(max-width:47.99rem) {
  .trade-grid .trades button { padding:.28rem .47rem; min-width:3.35rem; gap:.2rem; white-space:nowrap; }
  .trade-grid .recipe-catalog,.trade-grid .craft-command { padding:.5rem; gap:.38rem; }
  .trade-grid .recipe-tiles { grid-template-columns:repeat(auto-fill,minmax(min(100%,4.85rem),1fr)); max-height:12.75rem; }
  .trade-grid .recipe-tiles :deep(.recipe-tile) { --art-size:2.65rem; padding:.32rem .15rem; gap:.15rem; }
  .trade-grid .craft-command { --art-size:2.25rem; }
  .trade-grid :deep(.material-tile) { padding:.28rem; gap:.15rem; }
  .trade-grid .craft-command > .n-button { justify-self:stretch; }
  .trade-grid .quota-details summary { line-height:2rem; }
}
.forge-2 .recipe-tiles { display:flex; overflow:auto; scroll-snap-type:x proximity; max-height:none; }
.forge-2 .recipe-tiles .recipe-tile-wrap { flex:0 0 6rem; scroll-snap-align:start; }
.forge-3 .craft-command { order:-1; }
.forge-3 .product { --art-size:4rem; }
.forge-3 .recipe-tiles { grid-template-columns:repeat(auto-fill,minmax(4.65rem,1fr)); --art-size:2.4rem; }
@media(max-width:47.99rem) {
  .forge .recipe-catalog,.forge .craft-command,.forge .recipe-shortcuts { grid-row:auto; }
  .forge .craft-command { grid-template-columns:minmax(0,1fr); }
}
@media(min-width:48rem) {
  .forge .recipe-tiles { max-height:57svh; }
  .trade-grid .trades { flex-wrap:wrap; }
  .trade-grid .recipe-tiles { grid-template-columns:repeat(auto-fill,minmax(6.2rem,1fr)); }
  .forge-2 .workspace-layout { grid-template-columns:minmax(0,1fr); }
  .forge-2 .recipe-catalog,.forge-2 .craft-command,.forge-2 .recipe-shortcuts { grid-column:auto; grid-row:auto; }
  .forge-1 .workspace-layout { grid-template-columns:minmax(0,1.65fr) minmax(18rem,1fr); }
  .forge-1 .recipe-catalog { grid-column:1; }
  .forge-1 .craft-command,.forge-1 .recipe-shortcuts { grid-column:2; }
  .forge-3 .material-tiles { grid-template-columns:repeat(auto-fit,minmax(6rem,1fr)); max-width:none; }
  .forge-3 .craft-command { --art-size:4rem; }
  .forge-3 .product { --art-size:6rem; }
}
</style>
