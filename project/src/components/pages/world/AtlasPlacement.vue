<script setup lang="ts">
import { onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { MapPoint } from '@/entities/world/coordinates';
import { templates, type Template } from '@/services/api/simpleWorld';
import WorldCatalogGrid from './WorldCatalogGrid.vue';
import WorldBuildTile from './WorldBuildTile.vue';

// A response only applies to the selected local address.
const props = defineProps<{ nodeId: number; point: MapPoint }>();
const emit = defineEmits<{ preview: [enabled: boolean]; clear: [] }>();
const choices = shallowRef<Template[]>([]);
const chosen = shallowRef<Template>();
const pending = ref(true), failed = ref(false);
let generation = 0;
async function load() {
  const current = ++generation;
  const previous = chosen.value?.id;
  pending.value = true;
  failed.value = false;
  chosen.value = undefined;
  try {
    const list = await templates(props.nodeId, false, { x: props.point.x, y: props.point.y });
    if (generation !== current) return;
    choices.value = list.filter(t => t.compatible === true && typeof t.available === 'boolean');
    chosen.value = choices.value.find(t => t.id === previous && t.available);
  } catch {
    if (generation === current) failed.value = true;
  } finally {
    if (generation === current) {
      pending.value = false;
      if (previous && !chosen.value) emit('preview', false);
    }
  }
}
watch(() => [props.nodeId, props.point.x, props.point.y], load, { immediate: true });
onScopeDispose(() => { generation++; });
function toggle(item: Template) {
  if (!item.available || !item.compatible) return;
  chosen.value = chosen.value === item ? undefined : item;
  emit('preview', !!chosen.value);
}
</script>
<template lang="pug">
.placement(@keydown.esc.stop="emit('clear')")
  p(v-if="pending") Ищем подходящие постройки…
  template(v-else-if="failed")
    p Не удалось загрузить постройки.
    button(type="button" @click="load") Повторить
  p(v-else-if="!choices.length") Доступных построек пока нет.
  template(v-else)
    strong Подходящие постройки
    world-catalog-grid.choices(label="Предпросмотр построек")
      world-build-tile(preview v-for="item in choices" :key="item.id" :item="item" :selected="chosen === item"
        :disabled="!item.available" :ready="item.available === true"
        :reason="item.unavailable_reason || (item.available ? 'Ресурсы и оборудование доступны.' : 'Сейчас недоступно.')"
        @choose="toggle(item)")
    slot(v-if="chosen" :template="chosen")
</template>
<style scoped>
.placement { display: grid; gap: .65rem; min-width: 0; }
p { margin: 0; font-size: .9rem; }
button { color: inherit; background: var(--bg-surface-2); border: 1px solid #ffffff36; border-radius: .5rem; padding: .6rem .75rem; font: inherit; font-weight: 650; min-height: 2.75rem; cursor: pointer; }
button:hover { color: var(--primary); border-color: currentColor; }
</style>
