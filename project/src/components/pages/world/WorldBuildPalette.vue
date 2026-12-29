<script setup lang="ts">
import WorldSectionHeading from './WorldSectionHeading.vue';
import WorldCatalogFilters from './WorldCatalogFilters.vue';
import WorldCatalogGrid from './WorldCatalogGrid.vue';

import WorldBuildTile from './WorldBuildTile.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { NAlert, NButton, NSkeleton } from 'naive-ui';
import WorldHelpHint from './WorldHelpHint.vue';
import { useWorldBudget } from '@/hooks/useWorldBudget';
import BuildSettingsModal from './modals/BuildSettingsModal.vue';
import type { WorldNode, WorldMapData } from '@/entities/world/types';
import type { MapPoint } from '@/entities/world/coordinates';
import { selectedFreeCell } from '@/entities/world/placement';
import { templates, build, type Template, type Build } from '@/services/api/simpleWorld';
import { worldError } from '@/services/api/world';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { useCampsiteCraft } from '@/hooks/useCampsiteCraft';
const props = defineProps<{ preset?: Template; node: WorldNode; map: WorldMapData | null; selection: MapPoint[]; owner: number; session: number; revision: number; writable: boolean }>();
const emit = defineEmits<{ changed: [placedId?: number] }>();
const choices = ref<Template[]>([]), project = ref<Build | null>(null), open = ref(false), error = ref(''), loading = ref(false), name = ref('');
const search = ref(''), group = ref('all'), readyOnly = ref(false);
const groups = [
  { value: 'all', label: 'Все', icon: 'cubes' },
  { value: 'buildings', label: 'Здания', icon: 'house' },
  { value: 'land', label: 'Участки', icon: 'seedling' },
  { value: 'storage', label: 'Склады', icon: 'box' },
];
const groupFor = (item: Template) => item.kind === 'CHEST' ? 'storage' : item.kind === 'PLOT' || item.kind === 'BED' ? 'land' : 'buildings';
const filteredChoices = computed(() => choices.value.filter(item => item.name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()) && (group.value === 'all' || groupFor(item) === group.value) && (!readyOnly.value || item.available === true)));
const runner = useSimpleWorldCommand(computed(() => `${props.owner}.${props.node.id}.placement`), computed(() => props.session));
const placed = ref<number | null>(null), chosen = ref<Template | null>(null), position = ref<MapPoint | null>(null);
const { available: budgetAvailable, error: budgetError, refresh: refreshBudget } = useWorldBudget(computed(() => props.node.owned_by_me ? props.node.id : null), computed(() => props.session), computed(() => props.revision));
const draft = computed(() => chosen.value ? { price: chosen.value.economy?.price_cr ?? '0', minimumBudget: chosen.value.minimum_labor_budget ?? '0', budgetAvailable: budgetAvailable.value } : undefined);
const cell = computed(() => selectedFreeCell(props.selection, props.map));
const craftHref = useCampsiteCraft(computed(() => props.session), computed(() => props.node));
const missingResources = computed(() => choices.value.some(item => item.available === false));
const blocked = computed(() => !props.writable || !props.node.owned_by_me || props.node.status !== 'active' || loading.value || runner.busy.value || !!runner.pending.value);
let generation = 0;
watch(() => [props.node.id, props.session, props.revision], async () => {
  if (props.preset) return;
  const current = ++generation; error.value = ''; loading.value = true;
  try { const result = await templates(props.node.id, true); if (current === generation) choices.value = result; }
  catch (cause) { if (current === generation) error.value = worldError(cause); }
  finally { if (current === generation) loading.value = false; }
}, { immediate: true });
watch([() => props.node.id, () => props.session], () => { placed.value = null; choices.value = []; open.value = false; project.value = null; chosen.value = null; position.value = null; search.value = ''; group.value = 'all'; readyOnly.value = false; }, { flush: 'sync' });
function reason(item: Template) { return item.compatible === false ? item.unavailable_reason : !props.node.owned_by_me ? 'Требуются права владельца.' : props.node.status !== 'active' ? 'Сначала завершите строительство.' : !cell.value ? 'Выберите одну свободную открытую ячейку.' : item.unavailable_reason || 'Ресурсы и оборудование доступны.'; }
function accept(result: Record<string, unknown> | undefined) {
  if (!result?.build) return;
  project.value = build(result.build);
  open.value = false;
  placed.value = project.value.node_id;
  emit('changed', placed.value);
}
function choose(item: Template) {
  if (blocked.value || !cell.value || item.available !== true) return;
  chosen.value = item; position.value = { ...cell.value };
  project.value = null; name.value = item.name; open.value = true;
}
async function create(settings: { name: string; labor_budget: string; top_up: boolean }, retryRequest = false) {
  if (!chosen.value || !position.value || !props.writable || !props.node.owned_by_me ||
      !cell.value || cell.value.x !== position.value.x || cell.value.y !== position.value.y) return;
  const current = generation, item = chosen.value;
  const result = retryRequest ? await runner.retry() : await runner.submit('builds', { parent_id: props.node.id, template_id: item.id, ...settings, x: position.value.x, y: position.value.y,
    ...(item.economy ? { terms_digest: item.economy.terms_digest } : {}) });
  if (current === generation) accept(result);
}
async function retry() { const current = generation; const result = await runner.retry(); if (current === generation) accept(result); }
onScopeDispose(() => { generation++; });
</script>
<template lang="pug">
section.build-palette(aria-label="Каталог построек")
  world-section-heading.palette-heading(v-if="!preset" title="Постройки" icon="house" level="h3")
    world-help-hint(label="Как начать строительство")
      p Выберите свободную открытую ячейку на карте, затем объект.
      p Цена списывается из бюджета текущего объекта. При нехватке кредитов можно добавить разницу с личного баланса. Материалы нужны отдельно; труд владельца бесплатный.
      p Бюджет труда позволяет оплачивать помощь других игроков. Название и бюджет можно изменить позднее.
      router-link(v-if="missingResources" :to="craftHref") Открыть крафт для недостающих ресурсов
  n-alert.placement-notice(v-if="placed && !preset" type="success" closable @close="placed = null")
    p Объект размещён. Карта обновлена, можно начинать строительство.
    router-link(:to="`/world/nodes/${placed}#map`") Перейти к строительству →
  n-alert(closable v-if="error || runner.error.value" type="error") {{ error || runner.error.value }}
  n-button(:theme-overrides="worldActionButtonTheme" v-if="runner.pending.value && !runner.busy.value" @click="retry") Повторить запрос
  n-button(v-if="preset" :disabled="blocked || !cell" :theme-overrides="worldActionButtonTheme" @click="choose(preset)") Разместить · {{ preset.name }}
  template(v-else)
    world-catalog-filters(v-model:search="search" v-model:group="group" v-model:ready="readyOnly" :groups="groups" :count="filteredChoices.length" :total="choices.length")
    world-catalog-grid.build-tiles(label="Постройки" v-if="loading && !choices.length" role="status" aria-label="Загрузка плиток")
      n-skeleton(v-for="index in 6" :key="index" height="120px" :sharp="false")
    world-catalog-grid.build-tiles(label="Постройки" v-else)
      world-build-tile(v-for="item in filteredChoices" :key="item.id" :item="item" :reason="reason(item)" :disabled="blocked || !cell" :ready="item.available === true && node.owned_by_me && writable && node.status === 'active'" @choose="choose(item)")
    p.palette-empty(v-if="!loading && !filteredChoices.length") По этим фильтрам построек нет.
  build-settings-modal(:inline="!!preset" v-model:show="open" :project="project" :name="name" :owner="owner" :session="session" :draft="draft" :budget-error="budgetError" :creating="runner.busy.value" :creation-error="runner.error.value" :creation-pending="!!runner.pending.value" @refresh-budget="refreshBudget" @create="create" @saved="emit('changed')")
</template>
<style scoped>
.build-palette { display: grid; gap: .75rem; min-width: 0; }
.palette-empty { margin: 0; color: var(--text-muted); font-size: .8125rem; }
</style>
