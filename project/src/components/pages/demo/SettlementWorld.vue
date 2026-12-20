<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import { homeSettlement, settlementId, settlementMap, spacing } from '@/entities/demo/settlement';
import { nodeLabels, worldMapIcon, type WorldScreen } from '@/entities/world/types';
import { loadWorldScreen, worldError } from '@/services/api/world';
import MobileNav from '@/components/navbar/MobileNav.vue';
import RequestState from '@/components/RequestState.vue';
import PanMap from './PanMap.vue';
import SettlementScene from './SettlementScene.vue';

const route = useRoute();
const screen = shallowRef<WorldScreen>();
const loading = ref(false), error = ref(''), filter = ref('');
const pageSize = 50, shown = ref(pageSize);
const selected = ref<number>();
const pan = ref<InstanceType<typeof PanMap>>();
const heading = ref<HTMLElement>();
const nav = computed(() => screen.value?.navigation);
const map = computed(() => settlementMap(screen.value?.map?.items ?? [], screen.value?.map?.cells));
const current = computed(() => map.value.entries.find(e => e.node.id === selected.value) ?? map.value.first);
const chosen = computed(() => current.value?.node);
const listing = computed(() => {
  const q = filter.value.trim().toLowerCase();
  return q ? map.value.entries.filter(({ node }) => node.label.toLowerCase().includes(q)) : map.value.entries;
});
watch(filter, () => { shown.value = pageSize; });
const link = (node: number) => ({ path: '/demo/settlement', query: { node: String(node) } });
const focus = computed(() => current.value?.marker ?? { x: map.value.area.width / 2, y: map.value.area.height / 2 });

let generation = 0;
async function load() {
  const key = ++generation;
  loading.value = true; error.value = ''; screen.value = undefined;
  selected.value = undefined; filter.value = ''; shown.value = pageSize;
  try {
    const id = settlementId(route.query.node);
    let result = await loadWorldScreen(id);
    if (key !== generation) return;
    const settlement = id === null ? homeSettlement(result) : null;
    if (settlement !== null) result = await loadWorldScreen(settlement);
    if (key !== generation) return;
    if (result.navigation && result.map) screen.value = result;
    else error.value = 'Карта мира сейчас недоступна.';
  } catch (cause) {
    if (key === generation) error.value = worldError(cause);
  } finally {
    if (key === generation) loading.value = false;
  }
}
watch(() => route.query.node, () => {
  if (heading.value && heading.value.getBoundingClientRect().top < 0) heading.value.scrollIntoView();
  void load();
}, { immediate: true });
onScopeDispose(() => { generation++; });
function choose(id: number, fromList = false) {
  if (chosen.value?.id === id) pan.value?.center();
  else selected.value = id;
  if (fromList && window.matchMedia('(max-width: 59.99rem)').matches) heading.value?.scrollIntoView();
}
function step(delta: number) {
  const entries = map.value.entries;
  if (!current.value) return;
  const index = (entries.indexOf(current.value) + delta + entries.length) % entries.length;
  choose(entries[index].node.id);
}
</script>
<template lang="pug">
section.pane.line.world-heading(ref="heading")
  .line
    router-link.sq(v-if="nav?.parent_id" :to="link(nav.parent_id)" :aria-label="'Наверх · ' + nav.breadcrumbs.at(-2)?.label" :title="nav.breadcrumbs.at(-2)?.label")
      font-awesome-icon(icon="arrow-up" aria-hidden="true")
    div
      .note Карта мира · Только просмотр
      h1 {{ nav?.node.label ?? 'Посёлок' }}
  .line
    router-link.sq(v-if="route.query.node" to="/demo/settlement" aria-label="Моё поселение" title="Моё поселение")
      font-awesome-icon(icon="house" aria-hidden="true")
    button.sq(:disabled="loading" @click="load" aria-label="Обновить карту" title="Обновить карту")
      font-awesome-icon(icon="rotate" aria-hidden="true")
request-state(v-if="loading || error" :loading="loading" :error="error" @retry="load")
.demo-grid.live(v-else-if="nav")
  .stage
    section.pane.board
      pan-map(ref="pan" :label="'Карта · ' + nav.node.label" :min-span="5 * spacing" :area="map.area" :focus="focus")
        template(#default="{ view, scale }")
          settlement-scene(:markers="map.markers" :view="view" :scale="scale" :selected="chosen?.id" @choose="choose")
        template(#navigation)
          .empty.note(v-if="!chosen") На этом уровне нет видимых объектов
          .line.locate(v-else)
            button.sq(aria-label="Предыдущий объект" :disabled="map.entries.length < 2" @click="step(-1)")
              font-awesome-icon(icon="arrow-left" aria-hidden="true")
            button.center(@click="pan?.center()" :aria-label="'Показать на карте · ' + chosen.label" title="Показать выбранный объект на карте")
              font-awesome-icon(icon="crosshairs" aria-hidden="true")
              span {{ chosen.label }}
            button.sq(aria-label="Следующий объект" :disabled="map.entries.length < 2" @click="step(1)")
              font-awesome-icon(icon="arrow-right" aria-hidden="true")
    .line.note.drag-hint
      font-awesome-icon(icon="compass" aria-hidden="true")
      | Масштаб — колесо или два пальца
  .management
    section.pane.inspector(v-if="chosen")
      .line
        h2 #[font-awesome-icon(:icon="worldMapIcon(chosen)" aria-hidden="true")] {{ chosen.label }}
        span.coords {{ chosen.coordinates.x }}, {{ chosen.coordinates.y }}
      .note
        | {{ nodeLabels[chosen.type] }}
        span(v-if="chosen.owned_by_me")  · Ваш объект
        span(v-else-if="chosen.owner?.user")  · {{ chosen.owner.user.username }}
        span(v-if="chosen.is_here")  · Вы здесь
        span(v-if="chosen.status === 'constructing'")  · Строится
      .links
        router-link.action.inside(v-if="chosen.child_count" :to="link(chosen.id)")
          font-awesome-icon(icon="map" aria-hidden="true")
          | Внутрь · {{ chosen.child_count }}
        router-link.action(:to="'/world/nodes/' + chosen.id") Открыть в мире
    section.pane.directory(v-if="map.entries.length")
      .line
        h2 Объекты
        span.note {{ map.entries.length }}
      input(v-if="map.entries.length > 6" v-model="filter" type="search" aria-label="Найти объект" placeholder="Поиск по названию")
      .places
        button(v-for="{ node, icon } in listing.slice(0, shown)" :key="node.id" :aria-pressed="node.id === chosen?.id" @click="choose(node.id, true)")
          font-awesome-icon(:icon="icon" aria-hidden="true")
          span {{ node.label }}
          small {{ node.coordinates.x }}, {{ node.coordinates.y }}
        p.note(v-if="!listing.length") Ничего не найдено
      button(v-if="listing.length > shown" @click="shown += pageSize") Показать ещё
    router-link.action(:to="'/world/nodes/' + nav.node.id") Открыть «{{ nav.node.label }}» в мире
.line.map-help
  p.note Просмотр карты не перемещает персонажа. Для игровых действий откройте объект в мире.
mobile-nav
</template>
<style scoped>
.world-heading { scroll-margin-top: calc(var(--site-header-height, 4rem) + .5rem); }
.world-heading > .line:last-child { flex: none; }
.world-heading h1, .inspector h2, .inspector .note, .action { overflow-wrap: anywhere; min-width: 0; }
.world-heading .note { font-size: .75rem; }
.empty { text-align: center; padding: .8rem; }
.line.locate { flex: 1 0 8.25rem; gap: 0; }
.locate button.center { border: 0; flex: 1; background: transparent; }
.center svg, .places svg, .drag-hint svg { color: var(--primary); }
.center span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.line.drag-hint { justify-content: center; }
@media (max-width: 29rem) {
  .locate button.center { padding: 0; }
  .center span { display: none; }
}
.inspector, .directory { display: grid; gap: .625rem; }
.coords, .places small { color: var(--text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.links { display:flex; flex-wrap: wrap; gap:.5rem; }
.action { flex: 1 1 auto; display: flex; justify-content: center; align-items: center; gap: .5rem; font-weight: 650; color: var(--text); background: var(--bg-surface-2); border-radius: var(--control-radius); border: 1px solid var(--border); min-height: 2.75rem; padding: .5rem; text-align: center; }
.action:hover { border-color: var(--primary); }
.action.inside { color: var(--text-on-acc); background: var(--primary); }
.inside:hover { background: var(--primary-hover); }
.directory input { background: var(--bg-base); color: var(--text); padding: 0 .75rem; width: 100%; min-width: 0; height: 2.75rem; border: 1px solid var(--border); border-radius: var(--control-radius); font: inherit; }
.places { display: grid; gap: .25rem; max-height: 17.75rem; overflow: auto; }
.places button { display: grid; grid-template-columns: 1rem minmax(0, 1fr) auto; gap: .625rem; text-align: left; }
.places span { overflow-wrap: anywhere; }
.places button[aria-pressed="true"] { border-color: #b55f1e; background: var(--primary-soft); }
.map-help { padding-block: .5rem; flex-wrap: wrap; }
</style>
