<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { loadWorldScreen, worldError } from '@/services/api/world';
import { countryLink } from '@/entities/world/geography';
import { buildMapScene, rowHeight, spacing } from '@/entities/world/mapScene';
import type { WorldNode } from '@/entities/world/types';
import type { MapPoint } from '@/entities/world/coordinates';
import PanMap from './PanMap.vue';
import WorldMapScene from './WorldMapScene.vue';

const route = useRoute(), router = useRouter(), auth = useStore();
const world = shallowRef<WorldNode>();
const regions = shallowRef<WorldNode[]>([]);
const loading = ref(false), error = ref('');
const code = computed(() => route.params.country);
const overview = computed(() => '/world/atlas/' + world.value?.id);
const parent = computed(() => code.value ? overview.value : '/world/nodes/' + world.value?.id);
const focus = ref<number>();
const pan = ref<InstanceType<typeof PanMap>>();
let request = 0;
async function load() {
  const turn = ++request;
  loading.value = true; error.value = ''; world.value = undefined; regions.value = [];
  try {
    const id = Number(route.params.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('invalid-world');
    const page = await loadWorldScreen(id);
    if (turn !== request) return;
    if (page.world?.id !== id || page.world.type !== 'WORLD' || !page.map) {
      error.value = 'Карта мира недоступна.'; return;
    }
    world.value = page.world;
    regions.value = page.map.items.filter(n => n.type === 'REGION' && n.status !== 'archived');
  } catch (reason) { if (turn === request) error.value = worldError(reason); }
  finally { if (turn === request) loading.value = false; }
}
watch([() => route.params.id, () => auth.state.auth.revision], load, { immediate: true });
onScopeDispose(() => { request++; });

// Countries use one visible region as their overview marker. Never use a
// geographic marker's ID as the destination of a character command.
type Entry = { node: WorldNode; title: string; subtitle: string; to: string };
const entries = computed(() => {
  const seen = new Set<string>();
  return regions.value.flatMap<Entry>(region => {
    const c = region.country;
    if (code.value && c?.code !== code.value) return [];
    if (!code.value && c) {
      if (seen.has(c.code)) return [];
      seen.add(c.code);
      return [{ node: { ...region, label: c.name }, title: c.name, subtitle: 'Страна', to: countryLink(c) }];
    }
    return [{ node: { ...region, country: undefined }, title: region.label, subtitle: c ? 'Регион' : 'Регион без страны', to: '/world/nodes/' + region.id }];
  });
});
const title = computed(() => code.value ? regions.value.find(n => n.country?.code === code.value)?.country?.name ?? 'Страна недоступна' : 'Атлас стран');
const scene = computed(() => buildMapScene(entries.value.map(item => item.node)));
const midpoint = computed(() => ({ x: scene.value.area.width / 2, y: scene.value.area.height / 2 }));
const selected = computed(() => scene.value.entries.find(e => e.node.id === focus.value) ?? scene.value.first);
watch(code, () => { focus.value = undefined; });
function choose(id: number) {
  focus.value = id;
  if (selected.value) pan.value?.locate(selected.value.marker);
}
function zoom(value: number, _: MapPoint, point: MapPoint, direction: number) {
  if (value <= .65 && direction < 0 && code.value) { void router.push(overview.value); return; }
  if (value < 1.8 || direction < 0) return;
  const hit = scene.value.entries.find(e => Math.abs(e.marker.x - point.x) / spacing + Math.abs(e.marker.y - point.y) / rowHeight <= 1);
  const destination = hit && entries.value.find(e => e.node.id === hit.node.id);
  if (destination) void router.push(destination.to);
}
</script>

<template lang="pug">
main.container.atlas
  p(v-if="loading" role="status") Загружаем атлас…
  div(v-else-if="error" role="alert")
    p {{ error }}
    button(@click="load") Повторить
  template(v-else-if="world")
    nav(aria-label="География мира")
      router-link(:to="'/world/nodes/' + world.id") {{ world.label }}
      span ›
      router-link(v-if="code" :to="overview") Атлас стран
      span(v-if="code") ›
      strong {{ title }}
    h1 {{ title }}
    .columns(v-if="selected")
      section.map
        pan-map(ref="pan" :key="code || 'atlas'" single :label="title" :area="scene.area" :focus="focus ? selected.marker : midpoint" :min-span="scene.area.width" :fit-height="scene.area.height" @magnify="zoom")
          template(#default="{ view, scale }")
            world-map-scene(overview :markers="scene.markers" :view="view" :scale="scale" :selected="selected.node.id" @choose="choose($event)")
          template(#navigation)
            button(@click="choose(selected.node.id)") К выбору
      section.list
        h2 {{ code ? 'Регионы' : 'Страны и регионы' }}
        .entry(v-for="item in entries" :key="item.node.id" :class="{active: selected.node.id === item.node.id}")
          button(:aria-label="'Показать на карте: ' + item.title" @click="choose(item.node.id)")
            font-awesome-icon(icon="crosshairs")
          router-link(:to="item.to")
            small {{ item.subtitle }}
            strong {{ item.title }} →
        p Приблизьте отметку или откройте ссылку. Персонаж останется на месте.
    p(v-else) Нет доступных регионов.
    router-link(:to="parent") ← {{ code ? 'Все страны' : world.label }}
</template>
<style scoped>
.atlas { max-width: 1320px; padding-block: 1.5rem 5rem; }
.columns { display: grid; grid-template-columns: minmax(0, 1fr) minmax(17rem, 30%); gap: 1rem; margin-block: 1rem; }
.map, .list { border: 1px solid var(--border); background: var(--bg-surface); border-radius: 1rem; overflow: hidden; }
.list { padding: 1rem; }
h2 { margin: 0 0 .75rem; font-size: 1.1rem; }
.entry, nav { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; }
.entry { padding: .6rem; border-radius: .6rem; }
.active { background: var(--primary-soft); }
.entry a { flex: 1; min-width: 0; overflow-wrap: anywhere; }
small { display: block; }
small, p { color: var(--text-muted); }
button { min-width: 44px; min-height: 44px; color: var(--text); background: var(--bg-surface-2); border-radius: .5rem; border: 1px solid var(--border); cursor: pointer; }
@media (max-width: 50rem) { .columns { grid-template-columns: minmax(0, 1fr); } .map :deep(.pan-map) { max-height: 16rem; } }
</style>
