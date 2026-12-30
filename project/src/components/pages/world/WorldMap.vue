<script setup lang="ts">
import { budgetRevision } from '@/store/budgets';
import { canViewBudget } from '@/entities/world/nodeLayout';
import { territoryOffer } from '@/entities/world/cellSurvey';
import UserAvatar from '@/components/user/UserAvatar.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { NAlert, NButton, NSpin } from 'naive-ui';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import type { WorldMapData, WorldNode } from '@/entities/world/types';
import { occupiesCell } from '@/entities/world/coordinates';
import WorldMapBoard from './WorldMapBoard.vue';
import type { MapPoint } from '@/entities/world/coordinates';
import { nodeLabels, worldMapIcon } from '@/entities/world/types';
import { discountedCredits, formatExactCredits, creditCost, needsPersonalTopUp } from '@/entities/world/credits';
import { useWorldBudget } from '@/hooks/useWorldBudget';
import { loadGarden, previewGarden } from '@/services/api/worldGarden';
import { type MapPick, explorationPredecessors, mapAreaCells, mapPurchase, mapRange, mapTargets, requiredExplorerLevel, selectMapCells, withinMap } from '@/entities/world/mapSelection';
import { loadExplorer, previewProfession, previewMapCells, worldError } from '@/services/api/world';
import WorldBuildPanel from './WorldBuildPanel.vue';
import WorldCultivationPanel from './WorldCultivationPanel.vue';
import WorldHelpHint from './WorldHelpHint.vue';
import WorldPaymentSources from './WorldPaymentSources.vue';
import WorldObjectPreview from './WorldObjectPreview.vue';
import WorldRepairPanel from './WorldRepairPanel.vue';
import WorldPlacedItemPanel from './WorldPlacedItemPanel.vue';
import WorldHarvestPanel from './WorldHarvestPanel.vue';
import WorldActionBar, { type WorldAction } from './WorldActionBar.vue';
import AppFacts from '@/components/AppFacts.vue';
import WorldPanel from './WorldPanel.vue';
import { useStore } from 'vuex';
import { useRouter } from 'vue-router';

const props = withDefaults(defineProps<{ node: WorldNode; map: WorldMapData | null; writable: boolean; refreshing?: boolean; command: WorldCommandRunner; selection?: MapPoint[]; session?: number; workingNodeId?: number | null; active?: boolean; presence?: Record<number, number>; locationId?: number | null; mode?: 'map' | 'build' | 'items'; canBuild?: boolean; canPlace?: boolean }>(), { active: true, mode: 'map' });
const emit = defineEmits<{ 'update:selection': [MapPoint[]]; changed: [ids: number[]]; 'change-mode': [mode: 'map' | 'build' | 'items'] }>();
const auth = useStore(), owner = computed(() => Number(auth.getters['auth/user']?.id ?? 0));
const router = useRouter();
const inspector = ref<HTMLElement>();
const board = ref<InstanceType<typeof WorldMapBoard>>();
function showActions() {
  inspector.value?.scrollIntoView({ block: 'center' });
}
const nodeLink = (id: number) => `/world/nodes/${id}`;
const markerId = ref<number>();
const { available: availableBudget } = useWorldBudget(computed(() => canViewBudget(props.node) ? props.node.id : null), computed(() => props.session ?? 0), computed(() => props.node.revision));
const selected = ref<MapPoint[]>(props.selection ?? []), anchor = ref<MapPoint | null>(null);
const topUp = ref(true), calculating = ref(false), error = ref(''), professionNotice = ref(''), droppedCrop = ref<{ id: number; sequence: number } | null>(null);
const explorer = ref<Awaited<ReturnType<typeof loadExplorer>>>(null);
const garden = ref<Awaited<ReturnType<typeof loadGarden>> | null>(null), gardenLoading = ref(false), gardenError = ref('');
// Adapter for already purchased legacy beds; new maps always use common exploration.
const isGarden = computed(() => Boolean(props.node.extensions?.includes('garden') && props.map?.items.some(node => node.type === 'BED' && !node.details.unlocked)));
let gardenGeneration = 0, explorerGeneration = 0;
async function refreshGarden() {
  const current = ++gardenGeneration; garden.value = null; gardenError.value = '';
  if (!isGarden.value || !props.node.permissions.storage) { gardenLoading.value = false; return; }
  gardenLoading.value = true;
  try { const result = await loadGarden(props.node.id); if (current === gardenGeneration) garden.value = result; }
  catch (cause) { if (current === gardenGeneration) gardenError.value = worldError(cause); }
  finally { if (current === gardenGeneration) gardenLoading.value = false; }
}
watch([budgetRevision, () => props.node.id, () => props.node.revision, () => props.session], refreshGarden, { immediate: true });
let generation = 0, dropSequence = 0;
watch(selected, value => { generation++; calculating.value = false; error.value = ''; emit('update:selection', value); }, { flush: 'sync' });
watch([() => props.map?.exploration?.allowed && props.node.owned_by_me, () => props.node.id, () => props.session], async ([allowed]) => {
  const current = ++explorerGeneration; explorer.value = null; if (!allowed) return;
  try { const result = await loadExplorer(); if (current === explorerGeneration) explorer.value = result; }
  catch { /* The map still provides authoritative exploration requirements. */ }
}, { immediate: true });
const key = (p: MapPoint) => `${p.x}:${p.y}`;
const bounds = computed(() => props.map?.bounds ?? props.node.map ?? { x: -2, y: -2, width: 5, height: 5 });
const nodes = computed(() => (props.map?.items ?? []).filter(node => node.status !== 'archived'));
const selectedNode = computed(() => {
  if (selected.value.length !== 1) return;
  const marker = markerId.value && nodes.value.find(n => n.id === markerId.value);
  return marker && occupiesCell(marker, selected.value[0]) ? marker : nodes.value.find(n => occupiesCell(n, selected.value[0]));
});
const constructionNodes = computed(() => nodes.value.filter(n => (n.status === 'constructing' || n.details.last_build_id) && (n.id === props.workingNodeId || n.id === selectedNode.value?.id)));
const known = computed(() => new Map((props.map?.cells ?? []).map(c => [key(c), c.state])));
const state = (p: MapPoint) => known.value.get(key(p)) ?? 'closed';
const point = computed(() => selected.value.length === 1 ? selected.value[0] : null);
const lockedBed = (node: WorldNode) => node.type === 'BED' && !node.details.unlocked;
const lockedBeds = computed(() => nodes.value.filter(lockedBed));
const bedAt = (cell: MapPoint) => lockedBeds.value.find(node => occupiesCell(node, cell));
const visibleState = (cell: MapPoint) => bedAt(cell) ? 'bed' : state(cell);
const selectedState = computed(() => point.value ? state(point.value) : null);
const targets = computed(() => mapTargets(bounds.value, props.map?.cells ?? []));
const equipmentByCell = computed(() => new Map(props.map?.equipment_cells?.map(item => [key(item), item])));
const equipment = (p: MapPoint) => equipmentByCell.value.get(key(p));
const selectedItem = computed(() => point.value ? equipment(point.value) : undefined);
const occupiedCells = computed(() => new Set(nodes.value.map(n => key(n.coordinates))));
const footprints = computed(() => nodes.value.filter(n => n.footprint?.length));
const occupied = (p: MapPoint) => occupiedCells.value.has(key(p)) || !!equipment(p) || footprints.value.some(n => occupiesCell(n, p));
const freeCells = computed(() => targets.value.filter(cell => state(cell) === 'open' && !occupied(cell)));
const shortcuts = computed<WorldAction[]>(() => {
  const actions: WorldAction[] = [];
  if (props.mode === 'map' && cellActionsAllowed.value) {
    actions.push({ id: 'explore', label: 'Исследовать', icon: 'compass', disabled: !targets.value.some(canExploreCell), hint: 'Выбрана ближайшая доступная для исследования ячейка. Подтвердите действие в панели рядом с картой.' });
    actions.push({ id: 'buy', label: 'Купить', icon: 'coins', disabled: !targets.value.some(cell => state(cell) === 'discovered' && !occupied(cell)), hint: 'Выбрана исследованная ячейка. Проверьте стоимость и подтвердите покупку.' });
  }
  if (props.canBuild || props.canPlace) actions.push({ id: 'free', label: 'Свободное место', icon: 'plus', disabled: !freeCells.value.length, hint: 'Выбрана свободная ячейка для постройки или предмета. Покупки и размещения пока не происходит.' });
  if (props.mode !== 'map') actions.push({ id: 'map', label: 'К карте', icon: 'map' });
  if (selected.value.length) actions.push({ id: 'clear', label: 'Снять выбор', icon: 'xmark' });
  return actions;
});
function shortcut(action: string) {
  if (action === 'clear') { clearSelection(); return; }
  if (action === 'map' || action === 'build' || action === 'items') { emit('change-mode', action); return; }
  const origin = point.value ?? { x: 0, y: 0 };
  const candidates = action === 'free' ? freeCells.value : targets.value.filter(cell => action === 'explore' ? canExploreCell(cell) : state(cell) === 'discovered' && !occupied(cell));
  const nearest = [...candidates].sort((a, b) => Math.abs(a.x - origin.x) + Math.abs(a.y - origin.y) - Math.abs(b.x - origin.x) - Math.abs(b.y - origin.y))[0];
  if (nearest) { choose(nearest); board.value?.locate(nearest); }
}
const selectedFacts = computed(() => selectedNode.value ? [
  { key: 'coordinates', label: 'Координаты', icon: 'crosshairs', value: `${selectedNode.value.coordinates.x}, ${selectedNode.value.coordinates.y}` },
  { key: 'children', label: 'Дочерние объекты', icon: 'house', value: String(selectedNode.value.descendant_count) },
  { key: 'population', label: 'Жители с дочерними', icon: 'users', value: String(selectedNode.value.population_total) },
  ...(selectedNode.value.details.condition === undefined ? [] : [{ key: 'condition', label: 'Прочность', icon: 'shield-halved', value: `${selectedNode.value.details.condition} / ${selectedNode.value.details.max_condition ?? '—'}` }]),
] : []);
const allDiscovered = computed(() => selected.value.length > 0 && selected.value.every(p => state(p) === 'discovered' && !occupied(p)));
const selectedBeds = computed(() => selected.value.map(bedAt).filter((n): n is WorldNode => !!n));
const gardenSelection = computed(() => isGarden.value && selected.value.length > 0 && selectedBeds.value.length === selected.value.length && new Set(selectedBeds.value.map(n => n.id)).size === selected.value.length && selectedBeds.value.every(n => garden.value?.garden?.beds.some(b => b.node_id === n.id && !b.unlocked)));
const selectedOffer = computed(() => !isGarden.value && allDiscovered.value && props.map && selected.value.length === 1
  ? territoryOffer(props.map, [], selected.value[0]) : undefined);
const price = computed(() => {
  if (gardenSelection.value) {
    const prices = selectedBeds.value.map(n => garden.value!.garden!.beds.find(b => b.node_id === n.id)!.price);
    const gross = discountedCredits(prices), total = discountedCredits(prices, prices.length >= 3 ? 500 : 0), units = BigInt(gross.replace('.', '')) - BigInt(total.replace('.', ''));
    return { total, gross, discount: `${units / 10000n}.${String(units % 10000n).padStart(4, '0')}`, unitPrices: prices };
  }
  if (allDiscovered.value && props.map && (props.map.exploration?.survey || selected.value.length === 1)) {
    const offers = selected.value.length === 1 ? [selectedOffer.value]
      : [...selected.value].sort((a, b) => a.y - b.y || a.x - b.x).map(p => territoryOffer(props.map!, [], p));
    if (offers.some(o => !o || (o.known ?? 25) < 25)) return null;
    const unitPrices = offers.map(o => o!.price);
    const total = discountedCredits(unitPrices);
    return { total, gross: total, discount: '0.0000', unitPrices };
  }
  return allDiscovered.value && props.map?.pricing ? mapPurchase(props.map.pricing, [...selected.value].sort((a, b) => a.y - b.y || a.x - b.x)) : null;
});
const allClosed = computed(() => selected.value.length > 0 && selected.value.every(p => state(p) === 'closed' && !occupied(p)));
const missingPredecessors = (p: MapPoint) => explorationPredecessors(p).filter(cell => state(cell) !== 'open');
const requiredCells = computed(() => [...new Map(selected.value.flatMap(missingPredecessors).map(p => [`${p.x}:${p.y}`, p])).values()]);
const required = computed(() => Math.max(1, ...selected.value.map(requiredExplorerLevel)));
const explorerLevel = computed(() => Math.max(props.map?.exploration?.level ?? 0, explorer.value?.enrolled ? explorer.value.level : 0));
const levelAllowed = computed(() => !!props.map?.exploration?.allowed && explorerLevel.value >= required.value);
const neededElixirs = computed(() => selected.value.filter(p => requiredExplorerLevel(p) > (props.map?.exploration?.level ?? 0)).length);
const elixirAllowed = computed(() => !!props.map?.exploration?.allowed && neededElixirs.value > 0 && props.map.exploration.elixir_quantity >= neededElixirs.value);
const cellActionsAllowed = computed(() => props.writable && props.node.owned_by_me && (isGarden.value ? !!garden.value?.can_expand : !!props.map?.can_expand));
const canExploreCell = (p: MapPoint) => cellActionsAllowed.value && !isGarden.value && !!props.map?.exploration?.allowed && state(p) === 'closed' && !missingPredecessors(p).length && !occupied(p) && (explorerLevel.value >= requiredExplorerLevel(p) || (props.map.exploration?.elixir_quantity ?? 0) > 0);
const blocked = computed(() => props.refreshing || calculating.value || gardenLoading.value || props.command.busy.value || !!props.command.pending.value || !props.writable);
const canBuy = computed(() => !!price.value && (gardenSelection.value ? !!garden.value?.can_expand : !!props.map?.can_expand));
const selectedPrices = computed(() => {
  const prices = new Map<string, string>();
  const units = allDiscovered.value && price.value?.unitPrices;
  if (units) [...selected.value].sort((a, b) => a.y - b.y || a.x - b.x).forEach((p, i) => prices.set(key(p), units[i]));
  return prices;
});
const cellPrice = (cell: MapPoint) => {
  if (!props.map) return '';
  const offer = territoryOffer(props.map, [], cell);
  if (!offer) return '';
  return formatExactCredits(selectedPrices.value.get(key(cell)) ?? offer.price);
};
const selectionKind = computed(() => {
  const first = selected.value[0];
  if (!first || props.mode !== 'map') return;
  const kind = visibleState(first);
  if (selected.value.every(p => areaEligible(p) && visibleState(p) === kind)) return kind;
});

function choose(p: MapPoint, mode: MapPick = 'single') {
  error.value = '';
  if (props.mode !== 'map') mode = 'single';
  if (mode === 'range' || mode === 'extend') {
    selectArea(anchor.value ?? p, p, mode === 'extend');
    return;
  }
  // Ordinary taps accumulate compatible plots. Navigation and placement stay single-target.
  if (mode === 'tap') {
    mode = selectionKind.value && areaEligible(p) && selectionKind.value === visibleState(p) ? 'toggle' : 'single';
  }
  if (mode === 'toggle' && !areaEligible(p)) return;
  const current = mode === 'toggle' ? selected.value.filter(areaEligible) : [];
  const limit = props.map?.pricing?.max_quantity ?? 100;
  if (current.length >= limit && !current.some(c => key(c) === key(p))) {
    error.value = `За один раз можно выбрать до ${limit} участков.`;
    return;
  }
  if (mode === 'toggle' && current.length && visibleState(current[0]) !== visibleState(p)) {
    error.value = 'Выбирайте участки одного состояния. Чтобы начать заново, снимите выделение.';
    return;
  }
  markerId.value = undefined;
  selected.value = selectMapCells(current, p, mode, limit);
  anchor.value = selected.value.at(-1) ?? null;
}
function selectMarker(node: WorldNode, mode: MapPick = 'single') {
  choose(node.coordinates, mode);
  if (selected.value.length === 1 && key(selected.value[0]) === key(node.coordinates)) markerId.value = node.id;
}
function selectArea(from: MapPoint, to: MapPoint, additive: boolean) {
  const origin = areaOrigin(from, to), kind = visibleState(origin);
  const matches = (cell: MapPoint) => withinMap(cell, bounds.value) && visibleState(cell) === kind && areaEligible(cell);
  const limit = props.map?.pricing?.max_quantity ?? 100;
  const candidates = kind === 'closed' ? null : kind === 'bed' ? lockedBeds.value.map(n => n.coordinates) : targets.value;
  const cells = mapRange(from, to, candidates, matches, limit + 1);
  if (!cells.length) return;
  const keep = additive ? selected.value.filter(areaEligible) : [];
  if (keep.some(p => visibleState(p) !== kind)) {
    error.value = 'Выбирайте участки одного состояния. Чтобы начать заново, снимите выделение.';
    return;
  }
  markerId.value = undefined;
  const group = Array.from(new Map([...keep, ...cells].map(p => [key(p), p])).values());
  selected.value = group.slice(0, limit);
  if (group.length > limit) error.value = `Достигнут лимит. Выбрано участков — ${limit}.`;
  anchor.value = from;
}
function areaEligible(cell: MapPoint) {
  return !occupied(cell) || (isGarden.value && !equipment(cell) && !!bedAt(cell));
}
function areaOrigin(from: MapPoint, to: MapPoint) {
  if (areaEligible(from)) return from;
  if (areaEligible(to)) return to;
  return mapAreaCells(from, to, targets.value.filter(areaEligible), [])[0] ?? from;
}
const openingNode = ref<number | null>(null);
let openingGeneration = 0;
watch([() => props.node.id, () => props.session], () => { openingGeneration++; openingNode.value = null; }, {flush: 'sync'});
onScopeDispose(() => { openingGeneration++; });
function navigate(id: number) {
  if (openingNode.value !== null) return;
  if (id === props.node.parent_id) { void router.push(nodeLink(id)); return; }
  const child = props.map?.items.find(n => n.id === id);
  if (child) void openNode(child);
}
async function openNode(node: WorldNode) {
  if (lockedBed(node) || openingNode.value !== null) return;
  const current = openingGeneration; openingNode.value = node.id; error.value = '';
  try { await router.push(nodeLink(node.id)); }
  catch (cause) { if (current === openingGeneration) error.value = worldError(cause); }
  finally { if (current === openingGeneration) openingNode.value = null; }
}
function clearSelection() { markerId.value = undefined; selected.value = []; anchor.value = null; droppedCrop.value = null; }
function dropSeed(event: DragEvent, node: WorldNode) {
  if (node.type !== 'BED' || !node.details.unlocked || !node.permissions.storage) return;
  const id = Number(event.dataTransfer?.getData('application/x-ablaki-crop'));
  if (!Number.isSafeInteger(id) || id < 1) return;
  choose(node.coordinates); droppedCrop.value = { id, sequence: ++dropSequence };
}
async function act(action: 'explore' | 'buy') {
  const elixir = action === 'explore' && !levelAllowed.value && elixirAllowed.value;
  if (blocked.value || !cellActionsAllowed.value || !selected.value.length) return;
  if (action === 'explore' && (!props.map?.can_expand || !allClosed.value || requiredCells.value.length || !(elixir ? elixirAllowed.value : levelAllowed.value))) return;
  if (action === 'buy' && !canBuy.value) return;
  const expectedPrice = action === 'buy' ? price.value!.total : '0.0000';
  const personalTopUp = action === 'buy' && topUp.value && needsPersonalTopUp(expectedPrice, gardenSelection.value ? garden.value?.garden?.available_budget : availableBudget.value);
  const input = { cells: selected.value.map(p => ({ x: p.x, y: p.y })), top_up: personalTopUp, use_elixir: elixir };
  const current = ++generation, id = props.node.id; calculating.value = true; error.value = '';
  try {
    if (action === 'buy' && gardenSelection.value) {
      const payload = { quantity: selected.value.length, bed_ids: selectedBeds.value.map(n => n.id).sort((a, b) => a - b), top_up: personalTopUp };
      const result = await previewGarden(id, 'expand', payload);
      if (current !== generation || !cellActionsAllowed.value) return;
      if (result.payment?.total !== expectedPrice) { error.value = 'Цена изменилась. Обновите карту перед покупкой.'; return; }
      await props.command.submit(`/nodes/${id}/garden-expand`, payload, result.quote);
      if (current === generation && !props.command.pending.value && !props.command.error.value) void refreshGarden();
      return;
    }
    const quote = await previewMapCells(id, action, input);
    if (current !== generation || !cellActionsAllowed.value) return;
    if (quote.terms.price !== expectedPrice) { error.value = 'Цена изменилась. Обновите карту перед покупкой.'; return; }
    await props.command.submit(`/nodes/${id}/map-${action}`, input, quote);
  } catch (cause) { if (current === generation) error.value = worldError(cause); }
  finally { if (current === generation) calculating.value = false; }
}
watch(() => props.mode, mode => {
  if (mode !== 'map' && selected.value.length > 1) choose(selected.value.at(-1)!);
});
watch(() => props.selection, value => { if (value && JSON.stringify(value) !== JSON.stringify(selected.value)) selected.value = value; });
async function progress() {
  if (!explorer.value || blocked.value || !cellActionsAllowed.value) return;
  const action = explorer.value.enrolled ? 'level-up' : 'enroll', id = explorer.value.id;
  const current = ++explorerGeneration, node = props.node.id, session = props.session;
  const valid = () => current === explorerGeneration && node === props.node.id && session === props.session && cellActionsAllowed.value;
  calculating.value = true; error.value = ''; professionNotice.value = '';
  try {
    const quote = await previewProfession(id, action);
    if (valid()) {
      const result = await props.command.submit(`/professions/${id}/${action}`, {}, quote);
      if (result && valid()) {
        explorer.value = { ...explorer.value!, enrolled: true, level: action === 'level-up' ? explorer.value!.next!.level : explorer.value!.level };
        professionNotice.value = action === 'enroll'
          ? 'Профессия «Исследователь» открыта. Она позволяет исследовать дальние ячейки. Уровень повышается за опыт; если его пока недостаточно, используйте эликсир исследователя.'
          : `Уровень исследователя повышен до ${explorer.value.level}. Можно исследовать ячейки этого уровня.`;
        const refreshed = await loadExplorer();
        if (valid()) explorer.value = refreshed;
      }
    }
  }
  catch (cause) { if (valid()) error.value = worldError(cause); }
  finally { if (valid()) calculating.value = false; }
}
watch([() => props.node.id, () => props.session], () => { generation++; calculating.value = false; selected.value = []; anchor.value = null; error.value = ''; professionNotice.value = ''; }, { flush: 'sync' });
watch([() => props.writable, () => props.refreshing], () => { generation++; calculating.value = false; }, { flush: 'sync' });
watch(cellActionsAllowed, () => { generation++; calculating.value = false; error.value = ''; }, { flush: 'sync' });
onScopeDispose(() => { generation++; gardenGeneration++; explorerGeneration++; });
</script>

<template lang="pug">
.world-map-layout
  .world-map-main
    .world-map-window(v-if="map")
      .world-map-owner(v-if="node.owner?.user" role="group" aria-label="Владелец карты")
        user-avatar(:user="node.owner.user" :size="30" :show-rating="false")
      .map-opening-indicator(v-if="openingNode !== null" role="status" aria-live="polite" aria-busy="true")
        n-spin(size="small")
        span Открываем объект…
      world-map-board(:key="node.id" :navigate="active && mode === 'map' && !refreshing && !command.busy.value && !command.pending.value ? navigate : undefined" ref="board" :node="node" :map="map" :bounds="bounds" :selection="selected" :selected-node="selectedNode" :single="mode !== 'map'"
        :can-add="!!selectionKind && selected.length < (map.pricing?.max_quantity ?? 100)" :presence="presence" :location-id="locationId"
        :choose="choose" :select-marker="selectMarker" :select-area="selectArea" :clear-selection="clearSelection" :show-actions="showActions" :open-node="openNode" :drop-seed="dropSeed" :cell-price="cellPrice" :can-explore-cell="canExploreCell" :occupied="occupied" :equipment="equipment")
    world-action-bar.world-map-shortcuts(:items="shortcuts" label="Действия с картой" @select="shortcut")
  .world-map-side
    world-panel.world-map-inspector(as="aside" aria-live="polite")
      slot(name="information")
      template(v-if="writable")
        .map-construction-session(v-for="child in constructionNodes" :key="child.id" v-show="selectedNode?.id === child.id")
          world-build-panel(:node-id="child.id" :revision="child.revision" :owner="owner" :session="session ?? 0" :active="active" :show-result="selectedNode?.id === child.id" embedded @changed="emit('changed', [node.id, child.id])")
      section.map-cell-information(ref="inspector")
        button.world-inspector-close(v-if="selected.length" type="button" aria-label="Снять выделение" @click="clearSelection") ×
        template(v-if="selectedNode")
          h3.world-selected-heading
            font-awesome-icon(:icon="worldMapIcon(selectedNode)" :title="nodeLabels[selectedNode.type]" aria-hidden="true")
            span {{ selectedNode.label }}
          world-object-preview(:node="selectedNode" :session="session ?? 0" :active="active")
          world-repair-panel(:key="selectedNode.id" :node="selectedNode" :owner="owner" :session="session ?? 0" :writable="writable" @changed="emit('changed', [selectedNode.id])")
          world-help-hint.selected-node-info(label="Подробности выбранного объекта")
            app-facts(:items="selectedFacts")
          router-link.world-map-open(v-if="!lockedBed(selectedNode)" :to="nodeLink(selectedNode.id)")
            font-awesome-icon(icon="arrow-right" aria-hidden="true")
            |  Открыть объект
          world-harvest-panel(v-if="selectedNode.type === 'CHEST' && selectedNode.status === 'active' && selectedNode.extensions?.includes('harvest')" :key="`stock-${selectedNode.id}`" :node-id="selectedNode.id" :session="session ?? 0" :revision="selectedNode.revision" :command="command" :active="active" embedded)
        world-placed-item-panel(v-else-if="selectedItem" :item="selectedItem" :node-id="node.id" :session="session ?? 0" :command="command" :writable="writable" @changed="emit('changed', $event)")
        template(v-else-if="selected.length")
          span.world-map-kicker {{ point ? `Ячейка ${point.x}, ${point.y}` : `Выбрано ячеек: ${selected.length}` }}
          h3 {{ point && equipment(point) ? 'Занято оборудованием' : selectedState === 'open' ? 'Свободная ячейка' : allDiscovered ? (cellActionsAllowed ? 'Можно купить' : 'Исследованная ячейка') : point ? 'Не исследована' : selected.every(p => state(p) === 'open') ? 'Участки приобретены' : 'Выбранная область' }}
          world-action-bar(v-if="point && selectedState === 'open' && (canBuild || canPlace)" label="Разместить в ячейке" :items="[...(canBuild ? [{ id: 'build', label: 'Построить', icon: 'house', active: mode === 'build', hint: 'Выберите постройку в каталоге.' }] : []), ...(canPlace ? [{ id: 'items', label: 'Разместить предмет', icon: 'cubes', active: mode === 'items', hint: 'Выберите предмет в каталоге.' }] : [])]" @select="shortcut")
        template(v-else-if="node.status !== 'constructing' && !node.extensions?.some(feature => ['mining', 'cultivation'].includes(feature))")
          h3 Выберите ячейку
        section.map-cell-actions(v-if="cellActionsAllowed && selected.length && selected.some(p => visibleState(p) !== 'open') && !selectedItem && (!selectedNode || lockedBed(selectedNode))")
          p.map-predecessor-notice(v-if="allClosed && requiredCells.length" role="status") Сначала купите ячейки: {{ requiredCells.map(p => `${p.x}, ${p.y}`).join('; ') }}. Для диагонали нужны обе соседние стороны.
          .explore-action
            h4 Открытие ячеек
            world-help-hint(label="Исследование и покупка ячеек" symbol="!")
              p Нажимайте на участки одного типа. Повторное нажатие снимает отметку.
              p(v-if="isGarden") Закрытые грядки уже исследованы. Покупаются именно выбранные грядки за бюджет огорода.
              p(v-else) Неисследованные ячейки сначала исследуйте, затем купите. Нужен исследователь {{ required }}-го уровня; ваш уровень — {{ explorerLevel }}.
              p(v-if="!isGarden") Профессия «Исследователь» выбирается один раз и даёт доступ к дальним ячейкам. Повторно открывать её не нужно: повышайте уровень за накопленный опыт или используйте эликсир.
              p(v-if="explorer?.enrolled") Профессия уже открыта. Опыт: {{ explorer.xp }}{{ explorer.next ? `; для уровня ${explorer.next.level} нужно ${explorer.next.required_xp}` : '; достигнут максимальный уровень' }}.
              p(v-if="!isGarden") Если уровня недостаточно, автоматически расходуется один эликсир на каждую ячейку выше вашего уровня. Требуется {{ neededElixirs }}, в рюкзаке {{ map?.exploration?.elixir_quantity ?? 0 }}. При достаточном уровне эликсир не расходуется.
              p(v-if="!isGarden") Дальние ячейки исследуются от уже купленных соседних ячеек со стороны центра; для угла нужны обе стороны. Исследованной, но не купленной ячейки недостаточно.
              p(v-if="!isGarden && map?.exploration?.survey") В стоимость участка уже зачтены приобретённые и подаренные клетки. Доплата с личного баланса возможна только по вашему выбору.
              p(v-else) Цена зависит от кольца и указана в расчёте перед покупкой. Оплата из бюджета объекта; галочка разрешает доплату с личного баланса. От трёх ячеек — скидка 5%.
              p(v-if="!isGarden") Исследование и покупка повышают рейтинг. Награда уменьшается с ростом рейтинга и количеством уже выполненных действий.
              p(v-if="price && price.discount !== '0.0000'") Скидка: #[world-credits(exact :value="price.discount")] .
              p(v-if="!canBuy && !allClosed") {{ map?.exploration?.reason || 'Выделите закрытые либо исследованные свободные ячейки.' }}
              p(v-if="!isGarden && !map?.exploration?.allowed") {{ map?.exploration?.reason || 'Исследование этой карты пока недоступно.' }}
              p(v-if="!writable") Только просмотр: действия временно недоступны.
          n-button(:theme-overrides="worldActionButtonTheme" v-if="!isGarden && selected.some(p => state(p) === 'closed')" type="primary" :loading="calculating" :disabled="blocked || !map?.can_expand || !allClosed || requiredCells.length > 0 || (!levelAllowed && !elixirAllowed)" @click="act('explore')") {{ !levelAllowed && elixirAllowed ? `Исследовать ${selected.length} · ${neededElixirs} эликс.` : `Исследовать ${selected.length}` }}
          template(v-if="isGarden || selected.some(p => state(p) === 'discovered')")
            p(v-if="selectedOffer && (selectedOffer.known ?? 25) < 25") Исследовано {{ selectedOffer.known }} из 25. Осталось оплатить #[world-credits(exact :value="selectedOffer.price")] после полного исследования.
            p(v-else-if="price && map?.exploration?.survey && !isGarden") К оплате #[world-credits(exact :value="price.total")]
            p(v-else-if="price") {{ selected.length }} ячеек: #[world-credits(exact :value="price.gross")]  − #[world-credits(exact :value="price.discount")]  скидки = #[world-credits(exact :value="price.total")]
            world-payment-sources(v-model:checked="topUp" :price="price?.total" :available="gardenSelection ? garden?.garden?.available_budget : availableBudget" :disabled="blocked")
            n-button(v-if="price" :theme-overrides="worldActionButtonTheme" type="primary" :loading="calculating" :disabled="blocked || !canBuy" @click="act('buy')") Купить {{ selected.length }}#[world-credits(exact :value="price.total" cost)]
          n-button(:theme-overrides="worldActionButtonTheme" v-if="explorer && !isGarden && allClosed && !levelAllowed && !elixirAllowed && (!explorer.enrolled || explorer.next?.available)" :disabled="blocked" @click="progress") {{ explorer.enrolled ? `Повысить уровень до ${explorer.next?.level}` : 'Открыть профессию «Исследователь»' }}
        world-help-hint.map-selection-help(v-else-if="!selected.length && node.status !== 'constructing' && !node.extensions?.some(feature => ['mining', 'cultivation'].includes(feature))" label="Как выбрать ячейки" symbol="!")
          p Нажимайте на участки по очереди. Повторное нажатие снимает отметку. Двойное нажатие открывает объект.
        n-alert(closable v-if="error || gardenError" type="error" role="alert") {{ error || gardenError }}
        n-alert(closable v-if="professionNotice" type="success" role="status") {{ professionNotice }}
        n-button(:theme-overrides="worldActionButtonTheme" v-if="gardenError" :disabled="blocked" @click="refreshGarden") Обновить карту
      world-cultivation-panel.map-cultivation(v-if="selectedNode?.extensions?.includes('cultivation')" :key="selectedNode.id" :bed-id="selectedNode.id" :session="session ?? 0" :command="command" :dropped-crop="droppedCrop" :active="active")
    .world-map-catalog(v-if="$slots.objects" v-show="mode === 'build'")
      slot(name="objects")
    .world-map-catalog(v-if="$slots.items" v-show="mode === 'items'")
      slot(name="items")
    slot(name="placement")
</template>

<style scoped>
.map-cultivation { padding-top: .75rem; border-top: 1px solid var(--border); }.map-predecessor-notice { font-size: .8rem; color: var(--text-muted); }
.world-map-owner { justify-self: start; font-size: .8125rem; }
.world-map-window { position: relative; display: grid; gap: .5rem; min-width: 0; }
.map-opening-indicator { position: absolute; z-index: 2; top: .65rem; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: .55rem; padding: .6rem .9rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--bg-surface); color: var(--text); box-shadow: 0 4px 16px #0003; white-space: nowrap; pointer-events: none; }
.map-cell-information :deep(.map-selection-help) { position: absolute; right: 0; top: 0; }.map-cell-information:has(.map-selection-help) { padding-right: 2.75rem; min-height: 2.75rem; align-items: center; }
.world-map-layout { display: grid; gap: var(--gutter); align-items: start; min-width: 0; }
.world-map-side { display: grid; gap: var(--gutter); min-width: 0; }
.world-map-catalog { min-width: 0; padding: var(--panel-inset); border: 1px solid var(--border); border-radius: var(--panel-radius); background: var(--bg-surface); }
.map-cell-actions { display: grid; gap: .75rem; min-width: 0; }
.map-cell-actions h4 { margin: 0; }
.world-map-main { min-width: 0; display: grid; gap: .65rem; }
.explore-action { display: flex; flex-wrap: wrap; align-items: start; gap: .5rem; }
.world-map-inspector { font-size: .875rem; position: relative; }

.map-cell-actions > .n-button { justify-self: start; max-width: 100%; }
.map-cell-information { position: relative; display: grid; gap: .75rem; min-width: 0; }
.world-inspector-close:hover { background: var(--primary-soft); color: var(--primary-hover); }
.world-inspector-close { position: absolute; top: .35rem; right: .45rem; width: 2.75rem; height: 2.75rem; display: grid; place-items: center; border: 0; border-radius: .375rem; background: transparent; color: var(--text-muted); font-size: 1.3rem; cursor: pointer; }
.world-map-inspector h3, .world-map-inspector p { margin: 0; }
.world-map-kicker { min-height: 2.75rem; display: flex; align-items: center; padding-right: 2.75rem; color: var(--primary); font-size: .8rem; font-weight: 700; }
.world-selected-heading { min-height: 2.75rem; padding-right: 5.5rem; display: flex; align-items: center; gap: .5rem; }
.map-cell-information :deep(.selected-node-info) { position: absolute; right: 2.75rem; top: .35rem; }
.world-map-inspector dl { display: grid; grid-template-columns: 1fr auto; gap: .45rem .8rem; margin: 0; }
.world-map-inspector dt { color: var(--text-muted); }
.world-map-inspector dd { margin: 0; text-align: right; }
.world-map-open { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; justify-self: start; padding: .65rem .85rem; border-radius: .5rem; border: 1px solid var(--border); color: var(--text); min-height: 2.75rem; text-align: center; }
@media(min-width: 48rem) {
  .world-map-layout { grid-template-columns: minmax(0, 2fr) minmax(18rem, 1fr); }
}
</style>
