<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import RequestState from '@/components/RequestState.vue';
import { usePageRequest } from '@/hooks/usePageRequest';
import { loadCitySquare } from '@/services/api/world';

const route = useRoute(), router = useRouter();
const id = computed(() => route.params.id === undefined ? undefined : Number(route.params.id));
const { data: square, loading, error, refresh } = usePageRequest(
  () => loadCitySquare(id.value), null, [id],
);
watch([square, () => route.fullPath], ([place]) => {
  if (!place || !route.meta.legacyForum) return;
  const path = `/world/nodes/${place.id}${route.path}`;
  void router.replace({ path, query: route.query, hash: route.hash });
}, { immediate: true });
</script>
<template lang="pug">
request-state(:loading="loading" :error="error" @retry="refresh")
  template(v-if="square && square.id === id")
    nav.container.square-location(aria-label="Городская площадь")
      router-link(:to="`/world/nodes/${square.cityId}`") {{ square.cityName }}
      router-link(:to="`/world/nodes/${square.id}`") {{ square.name }}
      router-link(v-if="route.name === 'square-topic'" :to="`/world/nodes/${square.id}/forum`") Все разговоры
    router-view
</template>
<style scoped>
.square-location { display: flex; flex-wrap: wrap; gap: 1rem; margin-block: 1rem; }
</style>
