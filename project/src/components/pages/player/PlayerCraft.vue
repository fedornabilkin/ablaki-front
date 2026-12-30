<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { DemoLayout } from '@/entities/world/demoScreens';
import { workspaceNode } from '@/entities/world/workspaceNavigation';
import { startState } from '@/services/api/simpleWorld';
import { worldError } from '@/services/api/world';
import WorldWorkspace from '../world/WorldWorkspace.vue';
defineProps<{ demoLayout?: DemoLayout }>();
const route = useRoute();
const node = ref<number>(), loading = ref(false), error = ref(''), retry = ref(0);
const requested = computed(() => route.query.node);
watch([requested, retry], async ([value], _, cleanup) => {
  let active = true;
  cleanup(() => { active = false; });
  node.value = undefined;
  error.value = '';
  loading.value = true;
  try {
    if (value !== undefined) {
      node.value = workspaceNode(value);
      if (!node.value) error.value = 'Некорректный адрес мастерской.';
    } else {
      const home = await startState();
      if (active) node.value = home?.id;
    }
  } catch (cause) { if (active) error.value = worldError(cause); }
  finally { if (active) loading.value = false; }
}, { immediate: true });
</script>
<template lang="pug">
p(v-if="loading" role="status") Ищем мастерскую…
p(v-else-if="error" role="alert")
  | {{ error }}
  button.demo-tool(type="button" aria-label="Повторить" @click="retry++")
    font-awesome-icon(icon="rotate")
  router-link(to="/world/workspace/catalog") Все рецепты
world-workspace(v-else-if="node" :context-node-id="node" embedded :demo-layout="demoLayout ?? 1" :trade-grid="!demoLayout")
section(v-else)
  p Для изготовления нужна своя стоянка.
  router-link(to="/world") Выбрать место
  router-link(to="/world/workspace/catalog") Рецепты
</template>
<style scoped>
a,button { margin:.4rem; }
</style>
