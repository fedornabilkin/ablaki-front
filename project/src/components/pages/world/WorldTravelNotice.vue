<script setup lang="ts">
import { computed, inject, toRef, watch, onScopeDispose } from 'vue';
import { NAlert } from 'naive-ui';
import { useWorldPresence, worldTravelKey } from '@/hooks/useWorldPresence';
import WorldTravel from './WorldTravel.vue';

const props = defineProps<{ nodeId: number; session: number; message?: string; autoRevision?: number }>();
const page = inject(worldTravelKey, null);
// Repairs opened from the parent map can require a different destination.
const localNode = computed(() => page?.node.value === props.nodeId ? null : props.nodeId);
const local = useWorldPresence(localNode, toRef(props, 'session'), { enter: false, onWorkBlocked: page?.onWorkBlocked });
const travel = computed(() => localNode.value === null && page ? page.presence : local);
const label = computed(() => localNode.value === null && page ? page.label.value : 'Объект №' + props.nodeId);
const here = computed(() => travel.value.current.value?.node_id === props.nodeId);
const emit = defineEmits<{ arrived: [] }>();
// A server hint is valid for one explicit start, at one physical location.
// A different journey, a newer command or a rejected walk cancels that intent.
let attempted = false, awaiting: number | undefined, disposed = false;
onScopeDispose(() => { disposed = true; awaiting = undefined; });
watch(() => [props.autoRevision, props.session, props.nodeId], () => { awaiting = undefined; });
watch(() => props.autoRevision === undefined ? undefined : [travel.value.current.value, travel.value.busy.value, travel.value.destination.value, props.autoRevision], async () => {
  const state = travel.value, current = state.current.value, revision = props.autoRevision;
  if (disposed || revision === undefined || state.busy.value) return;
  if (state.error.value || !current) { awaiting = undefined; return; }
  if (awaiting !== undefined) {
    if (current.revision !== awaiting || (current.journey && current.journey.target_node_id !== props.nodeId)) {
      awaiting = undefined; return;
    }
    if (!current.journey && current.node_id === props.nodeId) {
      awaiting = undefined;
      emit('arrived');
    }
    return;
  }
  if (attempted || current.journey || current.node_id === props.nodeId || !state.enabled.value ||
      current.revision !== revision || state.destination.value?.node_id !== props.nodeId) return;
  attempted = true;
  if (state.destination.value.blocked) return;
  awaiting = revision + 1;
  await state.go();
}, { immediate: true, flush: 'post' });
</script>
<template lang="pug">
n-alert(:type="here ? 'success' : 'error'" :show-icon="false")
  .notice-target(:role="here ? 'status' : 'alert'")
    font-awesome-icon(:icon="here ? 'check' : 'flag'" aria-hidden="true")
    strong {{ here ? 'Вы на месте.' : (message || 'Сначала дойдите до объекта.') }}
    router-link(:to="'/world/nodes/' + nodeId") {{ label }}
  world-travel(v-if="!here && travel.current.value && travel.destination.value?.node_id === nodeId" notice :current="travel.current.value" :destination="travel.destination.value" :destination-label="label" :server-time="travel.serverTime.value" :busy="travel.busy.value" :error="travel.error.value" @go="travel.go")
  p(v-else-if="!here") {{ travel.error.value || (travel.current.value ? 'Маршрут недоступен.' : 'Уточняем маршрут…') }}
</template>
<style scoped>
.notice-target { display: flex; align-items: baseline; gap: .45rem; flex-wrap: wrap; }
.notice-target + section { margin-top: .35rem; }
</style>
