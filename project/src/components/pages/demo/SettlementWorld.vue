<script setup lang="ts">
import { onScopeDispose, provide, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { homeSettlement, settlementId } from '@/entities/demo/settlement';
import { loadWorldScreen, worldError } from '@/services/api/world';
import MobileNav from '@/components/navbar/MobileNav.vue';
import RequestState from '@/components/RequestState.vue';
import WorldPage from '../world/WorldPage.vue';
import { mapViewKey } from '../world/mapView';
import SettlementBoard from './SettlementBoard.vue';

const route = useRoute();
const id = ref<number>();
const error = ref('');
provide(mapViewKey, { id, board: SettlementBoard, link: node => '/demo/settlement?node=' + node });
let generation = 0;
async function load() {
  const key = ++generation;
  error.value = '';
  try {
    const target = settlementId(route.query.node);
    if (target !== null) { id.value = target; return; }
    id.value = undefined;
    const screen = await loadWorldScreen(null);
    if (key !== generation) return;
    id.value = homeSettlement(screen) ?? screen.navigation?.node.id;
    if (!id.value) error.value = 'Карта мира сейчас недоступна.';
  } catch (cause) {
    if (key === generation) { id.value = undefined; error.value = worldError(cause); }
  }
}
watch(() => route.query.node, load, { immediate: true });
onScopeDispose(() => { generation++; });
</script>
<template lang="pug">
.line.map-heading
  span.note Карта мира · Действия применяются в игре
  router-link.sq(v-if="route.query.node" to="/demo/settlement" aria-label="Моё поселение" title="Моё поселение")
    font-awesome-icon(icon="house" aria-hidden="true")
world-page.live(v-if="id")
request-state(v-else :loading="!error" :error="error" @retry="load")
mobile-nav
</template>
<style scoped>
.live { width: 100%; padding: 0; min-width: 0; }
.map-heading .sq { flex: none; width: 2.75rem; padding: 0; }
</style>
