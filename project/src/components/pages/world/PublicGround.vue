<script setup lang="ts">
import { ref, watch } from 'vue';
import config from '@/config/config';
import { integer, record } from '@/services/api/world';

const props = defineProps<{ node: number }>();
const open = ref(false);
const items = ref<{ name: string; quantity: number }[]>();
const error = ref(false);
watch([open, () => props.node], async ([visible, node], _, cleanup) => {
  items.value = undefined;
  error.value = false;
  if (!visible) return;
  const request = new AbortController();
  cleanup(() => request.abort());
  try {
    const response = await fetch(config.makeApiUrl('v1/world/atlas') + '?view=ground&id=' + integer(node, 1),
      { credentials: 'omit', cache: 'no-store', signal: request.signal });
    const data = record(await response.json());
    if (!response.ok || !Array.isArray(data.items) || data.items.length > 20) throw new Error();
    const list = data.items.map(value => {
      const row = record(value);
      if (typeof row.name !== 'string') throw new Error();
      return { name: row.name, quantity: integer(row.quantity, 1) };
    });
    if (!request.signal.aborted) items.value = list;
  } catch { if (!request.signal.aborted) error.value = true; }
});
</script>
<template lang="pug">
details(@toggle="open = $event.target.open")
  summary Предметы на земле
  div(role="status" v-if="open")
    p(v-if="error") Обзор пока недоступен.
    p(v-else-if="!items") Проверяем…
    p(v-else-if="!items.length") Нет публичных стопок.
    p(v-for="item in items" :key="item.name") {{ item.name }} × {{ item.quantity }}
</template>
