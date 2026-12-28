<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { loadWorldScreen, worldError } from '@/services/api/world';
import { atlasTile, boundaryLink, campsite, localPoint, scenePoint, sharedEdge, shareSide, tileAt, type AtlasTile } from '@/entities/world/campAtlas';
import { useAtlas } from './useAtlas';
import { accessible, conflicts } from '@/entities/world/mapZoom';
import { occupiesCell, type MapPoint } from '@/entities/world/coordinates';
import { deposit, landNames, unknownNames } from '@/entities/world/landscape';
import { buildingStage } from '@/entities/world/mapArt';
import { objectKind, sceneIcon } from '@/entities/world/mapScene';
import { nodeLabels, type WorldNode } from '@/entities/world/types';
import WorldMapBoard from './WorldMapBoard.vue';

const WorldStartPanel = defineAsyncComponent(() => import('./WorldStartPanel.vue'));
const route = useRoute(), router = useRouter(), auth = useStore();
const { tiles, active, bounds, sceneMap, gap, context, hold, levels, space, viewport, status, searching, otherPair, prepare, show, reset, read } = useAtlas();
const screen = computed(() => active.value?.page);
const node = computed(() => active.value?.node);
const map = computed(() => active.value?.map);
const innerPair = computed(() => node.value && map.value && boundaryLink(node.value, map.value));
const issues = computed(() => map.value ? conflicts(map.value) : []);
const loading = ref(false), error = ref('');
// A shorter object list must not clamp the page scroll while changing levels.
const container = ref<HTMLElement>();
const minimum = ref(0);
watch([active, gap], () => {
  const box = container.value?.getBoundingClientRect();
  if (box && box.top < 0) minimum.value = Math.ceil(window.innerHeight - box.top);
});
const board = ref<InstanceType<typeof WorldMapBoard>>();
const selected = shallowRef<WorldNode>();
const selection = ref<MapPoint[]>([]);
const focus = computed(() => selected.value ?? (!selection.value.length && !gap.value ? node.value : undefined));
const build = computed(() => focus.value && buildingStage(focus.value));
const actionLabel = computed(() => {
  const phase = build.value?.stage;
  if (phase === 'placed' || phase === 'building') return 'К строительству';
  if (phase === 'repair' && (focus.value?.owned_by_me || focus.value?.details.repair_active)) return 'К ремонту';
  return 'К действиям в объекте';
});
const cell = computed(() => active.value && selection.value[0] && localPoint(active.value, selection.value[0]));
const same = (a: MapPoint, b: MapPoint) => a.x === b.x && a.y === b.y;
const equipment = (p: MapPoint) => sceneMap.value?.equipment_cells?.find(item => same(item, p));
const hits = (p: MapPoint) => sceneMap.value?.items.filter(n => n.status !== 'archived' && occupiesCell(n, p)) ?? [];
const occupied = (p: MapPoint) => !!equipment(p) || hits(p).length > 0;
const item = computed(() => selection.value[0] && equipment(selection.value[0]));
const state = computed(() => map.value?.cells.find(c => cell.value && same(c, cell.value))?.state);
const owner = computed(() => Number(auth.getters?.['auth/user']?.id ?? 0));
const canSettle = computed(() => !!owner.value && screen.value?.capabilities?.world_write && map.value?.terrain &&
  node.value?.type === 'SETTLEMENT' && node.value.status === 'active' && node.value.visibility === 'public' &&
  cell.value && !occupied(selection.value[0]) && state.value !== 'discovered' && !screen.value.camps?.some(c => c.mine));
const description = computed(() => state.value === 'discovered' ? 'Исследовано · нужно приобрести'
  : node.value && unknownNames[node.value.type] || (state.value === 'open' ? 'Свободный участок' : 'Неисследованный участок'));
const resource = computed(() => {
  const land = map.value?.terrain;
  if (!land || !node.value || selected.value || item.value) return;
  if (cell.value) return landNames[deposit(land, cell.value)];
  if (campsite(node.value)) return landNames[Number(land.tiles[12])];
});
const kind = (n: WorldNode) => n.details.plot_kind === 'campsite' ? 'Стоянка' : nodeLabels[n.type];
// The screen axes of the isometric map run along diagonals.
function direction(tile: AtlasTile) {
  if (!active.value || active.value === tile) return '';
  const dx = tile.offset.x - active.value.offset.x, dy = tile.offset.y - active.value.offset.y;
  return 'rotate(' + Math.atan2(dx - dy, dx + dy) + 'rad)';
}
const noop = () => {};
function clear() { selected.value = undefined; selection.value = []; }
watch([active, gap], clear, { flush: 'sync' });
function focusTile(id: number) {
  if (loading.value) return;
  hold();
  gap.value = false;
  if (active.value?.node.id === id) return;
  const tile = tiles.value.find(t => t.node.id === id);
  if (tile) { clear(); active.value = tile; }
}
function centre(tile: AtlasTile) {
  if (loading.value) return;
  focusTile(tile.node.id);
  clear();
  board.value?.locate(tile.offset);
}
const adjoining = computed(() => {
  const tile = active.value;
  return tile && !gap.value ? tiles.value.filter(t => sharedEdge(tile, t) && (space.value || shareSide(t.node, tile.node))) : [];
});
const chosen = ref<number>();
const neighbour = computed(() => adjoining.value.find(t => t.node.id === chosen.value) ?? adjoining.value[0]);
const boundary = computed(() => active.value && neighbour.value && sharedEdge(active.value, neighbour.value));
watch(active, () => { chosen.value = undefined; }, { flush: 'sync' });
function showBoundary(a: AtlasTile, b: AtlasTile) {
  chosen.value = b.node.id;
  clear();
  board.value?.locate({ x: (a.offset.x + b.offset.x) / 2, y: (a.offset.y + b.offset.y) / 2 });
}
function chooseEdge(event: Event) {
  const id = Number((event.target as HTMLSelectElement).value);
  const target = adjoining.value.find(t => t.node.id === id);
  if (active.value && target) showBoundary(active.value, target);
}
// A link can request a particular side. It never authorizes or initiates a read by ID.
// Wait for the normal adjacency check and give up if the player already moved the map.
let requestedEdge: number | undefined;
function cancelEdge() { requestedEdge = undefined; }
watch([tiles, loading], () => {
  if (!requestedEdge || loading.value || !active.value) return;
  const target = adjoining.value.find(t => t.node.id === requestedEdge);
  if (!target) return;
  cancelEdge();
  showBoundary(active.value, target);
}, { flush: 'post' });
function pick(p: MapPoint) {
  const tile = tileAt(tiles.value, p);
  if (!tile || loading.value) return;
  focusTile(tile.node.id);
  selection.value = [p];
  const found = hits(p);
  const target = found.length === 1 && !equipment(p) ? found[0] : undefined;
  selected.value = tile.map.items.find(n => n.id === target?.id);
  if (selected.value && accessible(selected.value)) prepare(selected.value.id);
}
function select(n: WorldNode) {
  if (loading.value && n.parent_id !== node.value?.id) return;
  const tile = tiles.value.find(t => t.node.id === n.parent_id);
  const original = tile?.map.items.find(child => child.id === n.id);
  if (!tile || !original) return;
  focusTile(tile.node.id);
  selected.value = original;
  selection.value = [scenePoint(tile, original.coordinates)];
  if (accessible(original)) prepare(original.id);
}
function locate(n: WorldNode) { select(n); if (selection.value[0]) board.value?.locate(selection.value[0]); }

let request = 0;
let transition: { from: number; to: number; pivot?: MapPoint } | undefined;
function visit(id: number, pivot?: MapPoint) {
  if (loading.value || !node.value) return;
  const tile = tiles.value.find(t => t.node.id === id);
  if (tile) { centre(tile); return; }
  if (Number(route.params.id) === id && !route.query?.edge) { void load(); return; }
  transition = { from: node.value.id, to: id, pivot };
  void router.push('/world/atlas/' + id);
}
function open(n: WorldNode) { if (accessible(n)) visit(n.id); }
async function load(refresh = false) {
  const turn = ++request;
  const previous = transition;
  transition = undefined;
  const current = refresh && node.value?.id;
  if (refresh) { reset(); clear(); }
  loading.value = true; error.value = '';
  try {
    const id = current || (route.params.id ? Number(route.params.id) : null);
    if (id !== null && (!Number.isSafeInteger(id) || id < 1)) throw new Error('invalid-node');
    let page = id === null ? await loadWorldScreen(null, false, true) : await read(id);
    if (turn !== request) return;
    if (route.params.country) {
      const match = page.map?.items.find(n => n.type === 'COUNTRY' && n.code === route.params.country);
      if (!match) { error.value = 'Страна недоступна.'; return; }
      await router.replace('/world/atlas/' + match.id);
      return;
    }
    const first = id === null && page.camps?.[0];
    if (first && page.navigation?.node.id !== first.id) page = await read(first.id);
    if (turn !== request) return;
    const tile = atlasTile(page);
    if (!tile) { error.value = 'Карта недоступна.'; return; }
    clear();
    const edge = route.query?.edge;
    requestedEdge = typeof edge === 'string' && /^[1-9]\d*$/.test(edge) ? Number(edge) : undefined;
    show(tile);
    const arrival = previous?.to === tile.node.id ? previous : undefined;
    const returning = arrival && tile.map.items.find(n => n.id === arrival.from);
    if (returning) select(returning);
    await nextTick();
    if (turn === request) board.value?.frameAt(arrival?.pivot);
  } catch (reason) { if (turn === request) error.value = worldError(reason); }
  finally { if (turn === request) loading.value = false; }
}
watch(() => auth.state.auth.revision, () => {
  transition = undefined;
  reset();
  clear();
  void load();
}, { flush: 'sync' });
watch(() => route.fullPath, () => load(), { immediate: true });
onScopeDispose(() => { request++; });
</script>

<template lang="pug">
main.container.camp(ref="container" :style="{ minHeight: minimum + 'px' }")
  p(v-if="loading && !node" role="status") Загружаем карту…
  div(v-if="error && !node" role="alert")
    p {{ error }}
    button(@click="load()") Повторить
    router-link(to="/world") К миру
  template(v-if="node && map && map.bounds && screen?.navigation && bounds && sceneMap")
    header
      .context
        span.kicker(v-if="!gap") {{ kind(node) }} · {{ map.bounds.width }} × {{ map.bounds.height }} {{ node.is_here ? '· Вы здесь' : '' }}
        span.kicker(v-else) Обзор мира
        h1 {{ gap ? (context.at(-1)?.label || 'Мир') + ' · Неизученная территория' : node.label }}
      .layouts(role="group" aria-label="Доступные стоянки")
        button(v-for="camp in screen.camps" :key="camp.id" :aria-pressed="!gap && node.id === camp.id" :title="camp.label" @click="visit(camp.id)") {{ camp.mine ? 'Моя · ' + camp.label : camp.npc ? 'Стоянка бота' : camp.label }}
        button(aria-label="Обновить карту" title="Обновить карту" @click="load(true)")
          font-awesome-icon(icon="rotate")
    nav.trail(aria-label="Уровни карты")
      template(v-for="(n, i) in (gap ? context : screen.navigation.breadcrumbs)" :key="n.id")
        span(v-if="i" aria-hidden="true") ›
        button(v-if="gap || n.id !== node.id" @click="visit(n.id)") {{ n.label }}
        strong(v-else aria-current="page") {{ n.label }}
    p(v-if="!route.params.id && !screen.camps?.length" role="status") Доступных стоянок нет. Показана доступная карта.
    .layout
      section.canvas(aria-label="Карта" @pointerdown.capture="cancelEdge" @wheel.capture="cancelEdge" @keydown.capture="cancelEdge")
        world-map-board(:key="space?.entry" ref="board" overview single :space="space" :levels="levels" :viewport="viewport" :tiles="tiles" :boundary="boundary" :focus-tile="focusTile" :prepare="prepare" :node="node" :map="sceneMap" :bounds="bounds" :selection="selection" :selected-node="selected" :can-add="false"
          :choose="pick" :select-marker="select" :select-area="noop" :clear-selection="clear" :show-actions="noop" :open-node="open" :drop-seed="noop"
          :cell-price="() => ''" :can-explore-cell="() => false" :occupied="occupied" :equipment="equipment" :navigate="visit")
        span.progress(v-if="loading" role="status") Загружаем карту…
        .failed(v-if="error" role="alert")
          span {{ error }}
          button(@click="load()") Повторить
        p.warning(v-if="!gap && issues.length" role="alert") Пересечение объектов или выход за карту · {{ issues.join(' · ') }}
        p.help(v-if="searching" role="status") Ищем соседние карты…
      section.surroundings(aria-label="Соседние карты" @pointerdown.capture="cancelEdge" @keydown.capture="cancelEdge")
        .neighbours(v-if="tiles.length > 1" role="group" aria-label="Объекты на общей карте")
          button(v-for="t in tiles" :key="t.node.id" :aria-pressed="!gap && t.node.id === node.id" @click="centre(t)")
            font-awesome-icon(v-if="t !== active" icon="arrow-right" aria-hidden="true" :style="{ transform: direction(t) }")
            | {{ t.node.label }}
        .edges(v-if="!gap && active && neighbour")
          button(@click="showBoundary(active, neighbour)") Показать границу
          select(v-if="adjoining.length > 1" aria-label="Соседняя карта" :value="neighbour.node.id" @change="chooseEdge")
            option(v-for="t in adjoining" :key="t.node.id" :value="t.node.id") {{ t.node.label }}
          span(v-else) {{ neighbour.node.label }}
        p.help(v-if="status" role="status") {{ status }}
        router-link.pair(v-if="!gap && otherPair" :to="otherPair.to") {{ campsite(node) ? 'Граница других стоянок' : 'Граница других объектов' }} · {{ otherPair.label }}
        router-link.pair(v-if="!gap && innerPair" :to="innerPair.to") {{ campsite(node) ? 'Граница внутри стоянки' : 'Граница стоянок' }} · {{ innerPair.label }}
      aside
        section.card(v-if="gap" aria-live="polite")
          h2 {{ searching ? 'Загружаем участок…' : 'Нет открытого объекта' }}
          p Эта часть сетки доступна для осмотра. Двигайте карту дальше или отдалите её, чтобы увидеть окрестности.
          button(@click="load()") Вернуться к исходному объекту
        section.card(v-else aria-live="polite")
          .meta
            span.kicker {{ selected ? kind(selected) : cell ? 'Ячейка' : 'Обзор' }}
            span(v-if="cell") {{ cell.x }}, {{ cell.y }}
            span(v-else) Объектов · {{ map.items.length }}
          h2
            font-awesome-icon(:icon="selected ? sceneIcon(selected, objectKind(selected)) : item?.icon || 'map'")
            | {{ selected?.label ?? item?.name ?? (cell ? (occupied(selection[0]) ? 'Занятый участок' : description) : node.label) }}
          p(v-if="selected") {{ selected.is_here ? 'Вы здесь · ' : '' }}{{ selected.owned_by_me ? 'Ваш объект' : selected.owner?.user?.username ?? 'Объект на карте' }} · Внутри {{ selected.child_count }}
          p(v-else-if="item?.quantity") Количество · {{ item.quantity }}
          p(v-else-if="!cell") Выберите объект на карте или в списке. Осмотр не перемещает персонажа.
          p.land-info(v-if="resource") {{ cell ? 'Местность' : 'Преобладает' }} · {{ resource }}
          p(v-if="resource && cell && node.type === 'SETTLEMENT'") На стоянке здесь 15 из 25 ячеек будут с таким ресурсом.
          world-start-panel(v-if="canSettle && cell" :key="node.id" :node="node" :spot="cell" :owner="owner" :writable="true" :session="auth.state.auth.revision" @placed="id => router.push('/world/atlas/' + id)")
          .building-state(v-if="build" :data-stage="build.stage")
            .phase
              font-awesome-icon(:icon="build.icon" aria-hidden="true")
              | {{ build.label }}
            template(v-if="build.percent !== undefined && build.stage !== 'built'")
              .meta
                span {{ build.stage === 'repair' ? 'Прочность' : 'Готовность' }}
                strong {{ build.percent }}%
              progress(:value="build.percent" max="100" :aria-label="build.stage === 'repair' ? 'Прочность' : 'Готовность'")
          router-link.atlas-action(v-if="!selected || accessible(selected)" :class="{ primary: build && build.stage !== 'built' }" :to="'/world/nodes/' + (selected ?? node).id") {{ actionLabel }}
            font-awesome-icon(icon="arrow-right" aria-hidden="true")
          button(v-if="selected && accessible(selected)" :class="{ primary: !build || build.stage === 'built' }" @click="open(selected)") Приблизить →
          button(v-if="node.parent_id" @click="visit(node.parent_id)") ← На уровень выше
        section.objects(v-if="!gap && map.items.length")
          h3 На карте
          button(v-for="n in map.items" :key="n.id" :aria-pressed="selected?.id === n.id" @click="locate(n)")
            font-awesome-icon(:icon="sceneIcon(n, objectKind(n))")
            | {{ n.label }}
            span {{ n.coordinates.x }}, {{ n.coordinates.y }}
        p.help Перетащите карту мышью или пальцем. Приближайте колесом или двумя пальцами над объектом. Пустые клетки можно пересекать. Осмотр не перемещает персонажа.
</template>

<style scoped>
.camp { max-width: 1320px; padding-block: 1.4rem 5rem; --plot-open: #b8834f; --plot-discovered: #5ebdb0; --plot-closed: #686a72; }
header, .layouts, .trail, .meta, .legend, button, h2 { display: flex; align-items: center; gap: .6rem; }
header, .meta { justify-content: space-between; }
header { flex-wrap: wrap; }
.context { min-width: 0; max-width: 100%; flex: 1 1 16rem; }
h1, .layouts button { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.trail { min-height: 34px; overflow-x: auto; }
.trail > * { flex: none; white-space: nowrap; }
.failed { display: flex; align-items: center; gap: .75rem; }
.pair, .edges button { display: flex; align-items: center; min-height: 44px; font-size: .88rem; color: var(--primary); }
.edges { display: flex; align-items: center; gap: .75rem; margin-top: .25rem; }
.edges span { color: var(--text-muted); font-size: .9rem; }
.edges select { flex: 1; min-width: 0; min-height: 44px; padding: 0 .45rem; color: var(--text); background: var(--bg-surface-2); border: 1px solid var(--border); border-radius: .6rem; }
.edges button { background: none; border: 0; padding: 0; white-space: nowrap; flex: none; }
.neighbours { display: flex; gap: .45rem; overflow-x: auto; margin-top: .7rem; }
.neighbours button { flex: none; font-size: .86rem; }
.progress { position: absolute; top: .65rem; left: .65rem; border-radius: .6rem; padding: .5rem; pointer-events: none; background: var(--bg-surface); }
h1, h2, h3, p { margin: 0; }
h1 { font-size: clamp(1.35rem, 3vw, 2rem); }
h2 { font-size: 1.35rem; }
h3 { font-size: 1rem; margin-bottom: .65rem; }
.kicker { color: var(--primary); font-weight: 700; font-size: .73rem; letter-spacing: .08em; text-transform: uppercase; }
button { min-height: 44px; cursor: pointer; border: 1px solid var(--border); background: var(--bg-surface-2); color: var(--text); font-weight: 600; padding: 0 .85rem; border-radius: .6rem; justify-content: center; }
button:hover, button[aria-pressed=true] { border-color: var(--primary); color: var(--primary); }
button:focus-visible { outline: 2px solid var(--primary); }
.layouts { gap: .25rem; flex-wrap: wrap; }
.warning { color: var(--primary); padding-bottom: .75rem; }
.camp { overflow-wrap: anywhere; }
.canvas { position: relative; min-width: 0; }
.surroundings { grid-column: 1; min-width: 0; }
aside { grid-area: 1 / 2 / 3 / 3; }
.trail { margin-block: .4rem .8rem; font-size: .84rem; color: var(--text-muted); }
.trail button { background: none; padding: 0; border: none; color: inherit; min-height: 34px; }
.trail button:hover, .trail strong { color: var(--text); }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(19rem, 31%); grid-template-rows: auto 1fr; gap: .6rem 1rem; align-items: start; }
.card, .objects { border: 1px solid var(--border); border-radius: 1rem; background: var(--bg-surface); overflow: hidden; }
.canvas :deep(.pan-map) { height: clamp(22rem, 56vh, 37rem); max-height: none; aspect-ratio: auto; background: radial-gradient(ellipse at center,#25231d,#141415 75%); }
.canvas :deep(.map-tools) { padding: .6rem; justify-content: space-between; }
.canvas :deep(.label) { stroke: #131313; stroke-width: 3px; paint-order: stroke; }
aside, .card { display: grid; gap: .9rem; }
.card, .objects { padding: 1.2rem; }
.meta, p, .objects button span { color: var(--text-muted); }
.meta { font-size: .86rem; }
.building-state { display: grid; gap: .6rem; }
.phase, .atlas-action { display: flex; align-items: center; gap: .6rem; }
.phase svg { color: var(--primary); }
.building-state[data-stage="built"] svg { color: #80dfb1; }
.building-state progress { width: 100%; height: .7rem; border: 0; background: var(--border); border-radius: 1rem; overflow: hidden; accent-color: var(--primary); }
.building-state progress::-webkit-progress-bar { background: var(--border); }
.building-state progress::-webkit-progress-value { background: var(--primary); border-radius: 1rem; }
.atlas-action { justify-content: center; border-radius: .6rem; font-weight: 650; min-height: 44px; }
.primary { background: var(--primary); color: var(--text-on-acc,#19110a); border-color: transparent; }
.primary:hover { color: #141414; background: var(--primary-hover); }
.objects button { width: 100%; justify-content: start; background: none; border-color: transparent; }
.objects button[aria-pressed=true] { background: var(--primary-soft); }
.objects button span { margin-left: auto; font-size: .82rem; }
.help { line-height: 1.5; font-size: .86rem; }
@media(max-width: 53rem) {
  .camp { padding-top: .75rem; }
  .context { flex-basis: 100%; }
  .layouts { width: 100%; flex-wrap: nowrap; }
  .layouts button { display: block; min-width: 0; }
  .layouts button:last-child { flex: none; width: 44px; }
  .layout { grid-template-columns: minmax(0,1fr); gap: .7rem; }
  aside { display: contents; }
  .surroundings { order: 1; }
  .objects, aside > .help { order: 2; }
  .card { gap: .45rem; padding: .8rem; }
  .canvas :deep(.pan-map) { height: clamp(13rem, min(64vw, 32svh), 23rem); }
  .canvas :deep(.map-tools) { padding: .4rem; }
  .canvas :deep(.zoom button.percent) { width: 3rem; }
  .trail { min-height: 30px; margin: .15rem 0 .35rem; gap: .25rem .4rem; }
  .trail button { min-height: 30px; }
  .trail { flex-wrap: nowrap; overflow-x: auto; }
  .trail > * { flex: none; max-width: 80vw; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .layouts button, .center { padding-inline: .55rem; font-size: .8rem; }
}
@media(max-width: 22rem) {
  .canvas :deep(.label) { font-size: 11px; }
}
</style>
