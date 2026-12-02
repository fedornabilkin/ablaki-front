<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import RequestState from '@/components/RequestState.vue';
import { loadCasinoNode, worldError } from '@/services/api/world';

const route = useRoute(), router = useRouter(), store = useStore();
const attempt = ref(0), error = ref('');
watch([() => route.fullPath, () => store.state.auth.revision, attempt], async (_, __, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  error.value = '';
  try {
    const id = await loadCasinoNode();
    if (!current) return;
    const { kind, section } = route.params;
    const suffix = kind ? `/casino/${kind}${section ? '/' + section : ''}` : '';
    await router.replace({ path: `/world/nodes/${id}${suffix}`, query: route.query, hash: route.hash });
  } catch (cause) { if (current) error.value = worldError(cause); }
}, { immediate: true });
</script>
<template lang="pug">
.container.page
  request-state(:loading="!error" :error="error" @retry="attempt++")
</template>
