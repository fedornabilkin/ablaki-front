<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue';
import type { MapPoint } from '@/entities/world/coordinates';
import { templates, type Template } from '@/services/api/simpleWorld';

// One instance per camp and session. Changing the point keeps the same catalogue.
const props = defineProps<{ nodeId: number; point: MapPoint }>();
const emit = defineEmits<{ preview: [enabled: boolean]; clear: [] }>();
const choices = shallowRef<Template[]>([]);
const chosen = shallowRef<Template>();
const pending = ref(true), failed = ref(false);
async function load() {
  pending.value = true;
  failed.value = false;
  try {
    const list = await templates(props.nodeId);
    choices.value = list.filter(t => t.compatible === true && t.available === true);
  } catch {
    failed.value = true;
  } finally {
    pending.value = false;
  }
}
onMounted(load);
function toggle(item: Template) {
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
    strong Примерить постройку
    .choices(role="group" aria-label="Предпросмотр построек")
      button(v-for="item in choices" :key="item.id" type="button" :aria-pressed="chosen === item" @click="toggle(item)") {{ item.name }}
    template(v-if="chosen")
      //- BuildForm places one new object at x,y. Its internal map size is unrelated.
      .key
        span Место · 1 клетка
        span Занято
        span Недоступно
      router-link(:to="{ path: '/world/nodes/' + nodeId, query: { cell: point.x + ',' + point.y }, hash: '#build' }") К каталогу построек →
    p(v-else) Выберите вариант, чтобы увидеть его на карте.
</template>
<style scoped>
.placement { display: grid; gap: .65rem; min-width: 0; }
p { margin: 0; }
.choices, .key { display: flex; flex-wrap: wrap; gap: .45rem; }
.choices { max-height: 10rem; overflow-y: auto; }
button, a { color: inherit; background: var(--bg-surface-2); border: 1px solid #ffffff36; border-radius: .5rem; padding: .6rem .75rem; font: inherit; font-weight: 650; min-height: 2.75rem; cursor: pointer; overflow-wrap: anywhere; }
button:hover, a { color: var(--primary); border-color: currentColor; text-align: center; text-decoration: none; }
button[aria-pressed=true] { background: #69f3c41f; color: #7dfbd0; border-color: currentColor; }
.key, p { font-size: .9rem; }
.key span::before { content: ''; display: inline-block; width: .62rem; height: .62rem; margin-right: .4rem; border: 2px solid #7dfbd0; transform: rotate(45deg); }
.key span:nth-child(2)::before { border-color: #ff8370; }
.key span:last-child::before { border: 2px dashed #ccc; }
</style>
