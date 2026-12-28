<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { loadWorldScreen, worldError } from '@/services/api/world';
import { accessible, conflicts } from '@/entities/world/mapZoom';
import { occupiesCell, type MapPoint } from '@/entities/world/coordinates';
import { sceneIcon } from '@/entities/world/mapScene';
import { nodeLabels, type WorldNode, type WorldScreen } from '@/entities/world/types';
import WorldMapBoard from './WorldMapBoard.vue';

const route = useRoute(), router = useRouter(), auth = useStore();
const screen = shallowRef<WorldScreen>();
const node = computed(() => screen.value?.navigation?.node);
const map = computed(() => screen.value?.map);
const issues = computed(() => map.value ? conflicts(map.value) : []);
const loading = ref(false), error = ref('');
const board = ref<InstanceType<typeof WorldMapBoard>>();
const selected = shallowRef<WorldNode>();
const selection = ref<MapPoint[]>([]);
const cell = computed(() => selection.value[0]);
const same = (a: MapPoint, b: MapPoint) => a.x === b.x && a.y === b.y;
const equipment = (p: MapPoint) => map.value?.equipment_cells?.find(item => same(item, p));
const hits = (p: MapPoint) => map.value?.items.filter(n => n.status !== 'archived' && occupiesCell(n, p)) ?? [];
const occupied = (p: MapPoint) => !!equipment(p) || hits(p).length > 0;
const item = computed(() => cell.value && equipment(cell.value));
const state = computed(() => map.value?.cells.find(c => cell.value && same(c, cell.value))?.state);
const description = computed(() => state.value === 'open' ? 'Свободный участок'
  : state.value === 'discovered' ? 'Исследованный участок' : 'Новый участок');
const kind = (n: WorldNode) => n.details.plot_kind === 'campsite' ? 'Стоянка' : nodeLabels[n.type];
const noop = () => {};
function clear() { selected.value = undefined; selection.value = []; }
function pick(p: MapPoint) {
  selection.value = [p];
  const found = hits(p);
  selected.value = found.length === 1 && !equipment(p) ? found[0] : undefined;
}
function select(n: WorldNode) { selected.value = n; selection.value = [n.coordinates]; }
function locate(n: WorldNode) { select(n); board.value?.locate(n.coordinates); }

let request = 0;
let transition: { from: number; to: number; pivot?: MapPoint } | undefined;
function visit(id: number, pivot?: MapPoint) {
  if (loading.value || !node.value || id === node.value.id) return;
  transition = { from: node.value.id, to: id, pivot };
  void router.push('/world/atlas/' + id);
}
function open(n: WorldNode) { if (accessible(n)) visit(n.id); }
async function load() {
  const turn = ++request;
  const previous = transition;
  transition = undefined;
  loading.value = true; error.value = ''; screen.value = undefined; clear();
  try {
    const id = route.params.id ? Number(route.params.id) : null;
    if (id !== null && (!Number.isSafeInteger(id) || id < 1)) throw new Error('invalid-node');
    let page = await loadWorldScreen(id, false, true);
    if (turn !== request) return;
    if (route.params.country) {
      const match = page.map?.items.find(n => n.type === 'COUNTRY' && n.code === route.params.country);
      if (!match) { error.value = 'Страна недоступна.'; return; }
      await router.replace('/world/atlas/' + match.id);
      return;
    }
    const first = id === null && page.camps?.[0];
    if (first && page.navigation?.node.id !== first.id) page = await loadWorldScreen(first.id, false, true);
    if (turn !== request) return;
    if (!page.navigation || !page.map?.bounds) { error.value = 'Карта недоступна.'; return; }
    screen.value = page;
    if (previous?.to === page.navigation.node.id) {
      const returning = page.map.items.find(n => n.id === previous.from);
      if (returning) select(returning);
    }
    loading.value = false;
    await nextTick();
    if (turn === request && previous?.to === page.navigation.node.id) board.value?.frameAt(previous.pivot);
  } catch (reason) { if (turn === request) error.value = worldError(reason); }
  finally { if (turn === request) loading.value = false; }
}
watch([() => route.fullPath, () => auth.state.auth.revision], load, { immediate: true });
onScopeDispose(() => { request++; });
</script>

<template lang="pug">
main.container.camp
  p(v-if="loading" role="status") Загружаем карту…
  div(v-else-if="error" role="alert")
    p {{ error }}
    button(@click="load") Повторить
    router-link(to="/world") К миру
  template(v-else-if="node && map && map.bounds && screen?.navigation")
    header
      .context
        span.kicker {{ kind(node) }} · {{ map.bounds.width }} × {{ map.bounds.height }} {{ node.is_here ? '· Вы здесь' : '' }}
        h1 {{ node.label }}
      .layouts(role="group" aria-label="Доступные стоянки")
        button(v-for="camp in screen.camps" :key="camp.id" :aria-pressed="node.id === camp.id" :title="camp.label" @click="visit(camp.id)") {{ camp.mine ? 'Моя · ' + camp.label : camp.npc ? 'Стоянка бота' : camp.label }}
        button(aria-label="Обновить карту" title="Обновить карту" @click="load")
          font-awesome-icon(icon="rotate")
    nav.trail(aria-label="Уровни карты")
      template(v-for="(n, i) in screen.navigation.breadcrumbs" :key="n.id")
        span(v-if="i" aria-hidden="true") ›
        button(v-if="n.id !== node.id" @click="visit(n.id)") {{ n.label }}
        strong(v-else aria-current="page") {{ n.label }}
    p(v-if="!route.params.id && !screen.camps?.length" role="status") Доступных стоянок нет. Показана доступная карта.
    p.warning(v-if="issues.length" role="alert") Пересечение объектов или выход за карту · {{ issues.join(' · ') }}
    .layout
      section.canvas(aria-label="Карта")
        world-map-board(ref="board" :key="node.id" overview single :node="node" :map="map" :bounds="map.bounds" :selection="selection" :selected-node="selected" :can-add="false"
          :choose="pick" :select-marker="select" :select-area="noop" :clear-selection="clear" :show-actions="noop" :open-node="open" :drop-seed="noop"
          :cell-price="() => ''" :can-explore-cell="() => false" :occupied="occupied" :equipment="equipment" :navigate="visit")
      aside
        section.card(aria-live="polite")
          .meta
            span.kicker {{ selected ? kind(selected) : cell ? 'Ячейка' : 'Обзор' }}
            span(v-if="cell") {{ cell.x }}, {{ cell.y }}
            span(v-else) Объектов · {{ map.items.length }}
          h2
            font-awesome-icon(:icon="selected ? sceneIcon(selected) : item?.icon || 'map'")
            | {{ selected?.label ?? item?.name ?? (cell ? (occupied(cell) ? 'Занятый участок' : description) : node.label) }}
          p(v-if="selected") {{ selected.is_here ? 'Вы здесь · ' : '' }}{{ selected.owned_by_me ? 'Ваш объект' : selected.owner?.user?.username ?? 'Объект на карте' }} · Внутри {{ selected.child_count }}
          p(v-else-if="item?.quantity") Количество · {{ item.quantity }}
          p(v-else-if="!cell") Выберите объект на карте или в списке. Осмотр не перемещает персонажа.
          button.primary(v-if="selected && accessible(selected)" @click="open(selected)") Приблизить →
          router-link(v-if="!selected || accessible(selected)" :to="'/world/nodes/' + (selected ?? node).id") К действиям в объекте
          button(v-if="node.parent_id" @click="visit(node.parent_id)") ← На уровень выше
        section.objects(v-if="map.items.length")
          h3 На карте
          button(v-for="n in map.items" :key="n.id" :aria-pressed="selected?.id === n.id" @click="locate(n)")
            font-awesome-icon(:icon="sceneIcon(n)")
            | {{ n.label }}
            span {{ n.coordinates.x }}, {{ n.coordinates.y }}
        p.help Перетащите карту мышью или пальцем. Приближайте колесом или двумя пальцами над объектом. От 180% откроется объект, при 65% и ниже — родитель.
</template>

<style scoped>
.camp { max-width: 1320px; padding-block: 1.4rem 5rem; --plot-open: #b8834f; --plot-discovered: #5ebdb0; --plot-closed: #686a72; }
header, .layouts, .trail, .meta, .legend, button, h2 { display: flex; align-items: center; gap: .6rem; }
header, .meta { justify-content: space-between; }
header, .trail { flex-wrap: wrap; }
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
.canvas { min-width: 0; padding-bottom: .6rem; }
.trail { margin-block: .4rem .8rem; font-size: .84rem; color: var(--text-muted); }
.trail button { background: none; padding: 0; border: none; color: inherit; min-height: 34px; }
.trail button:hover, .trail strong { color: var(--text); }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(19rem, 31%); gap: 1rem; align-items: start; }
.card, .objects { border: 1px solid var(--border); border-radius: 1rem; background: var(--bg-surface); overflow: hidden; }
.canvas :deep(.pan-map) { height: clamp(22rem, 56vh, 37rem); max-height: none; aspect-ratio: auto; background: radial-gradient(ellipse at center,#25231d,#141415 75%); }
.canvas :deep(.map-tools) { padding: .6rem; justify-content: space-between; }
.canvas :deep(.label) { stroke: #131313; stroke-width: 3px; paint-order: stroke; }
aside, .card { display: grid; gap: .9rem; }
.card, .objects { padding: 1.2rem; }
.meta, p, .objects button span { color: var(--text-muted); }
.meta { font-size: .86rem; }
.primary { background: var(--primary); color: var(--text-on-acc,#19110a); border-color: transparent; }
.primary:hover { color: #141414; background: var(--primary-hover); }
.objects button { width: 100%; justify-content: start; background: none; border-color: transparent; }
.objects button[aria-pressed=true] { background: var(--primary-soft); }
.objects button span { margin-left: auto; font-size: .82rem; }
.help { line-height: 1.5; font-size: .86rem; }
@media(max-width: 53rem) {
  .camp { padding-top: .75rem; }
  .layout { grid-template-columns: minmax(0,1fr); gap: .7rem; }
  .card { gap: .45rem; padding: .8rem; }
  .canvas :deep(.pan-map) { height: clamp(13rem, min(64vw, 32svh), 23rem); }
  .canvas :deep(.map-tools) { padding: .4rem; }
  .canvas :deep(.zoom button.percent) { width: 3rem; }
  .trail { margin: .15rem 0 .35rem; gap: .25rem .4rem; }
  .trail button { min-height: 30px; }
  .trail { flex-wrap: nowrap; overflow-x: auto; }
  .trail > * { flex: none; max-width: 80vw; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .layouts button, .center { padding-inline: .55rem; font-size: .8rem; }
}
@media(max-width: 22rem) {
  .canvas :deep(.label) { font-size: 11px; }
}
</style>
