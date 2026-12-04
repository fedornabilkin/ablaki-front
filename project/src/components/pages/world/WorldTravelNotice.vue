<script setup lang="ts">
import { computed, inject, toRef } from 'vue';
import { NAlert } from 'naive-ui';
import { useWorldPresence, worldTravelKey } from '@/hooks/useWorldPresence';
import WorldTravel from './WorldTravel.vue';

const props = defineProps<{ nodeId: number; session: number; message?: string }>();
const page = inject(worldTravelKey, null);
// Repairs opened from the parent map can require a different destination.
const localNode = computed(() => page?.node.value === props.nodeId ? null : props.nodeId);
const local = useWorldPresence(localNode, toRef(props, 'session'), { enter: false, onWorkBlocked: page?.onWorkBlocked });
const travel = computed(() => localNode.value === null && page ? page.presence : local);
const label = computed(() => localNode.value === null && page ? page.label.value : 'Объект №' + props.nodeId);
const here = computed(() => travel.value.current.value?.node_id === props.nodeId);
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
