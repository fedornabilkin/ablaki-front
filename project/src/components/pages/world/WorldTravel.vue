<script setup lang="ts">
import { computed } from 'vue';
import { NButton } from 'naive-ui';
import { useServerClock } from '@/hooks/useServerClock';
import type { CharacterLocation, Destination } from '@/services/api/worldPresence';

const props = defineProps<{ current: CharacterLocation; destination: Destination; destinationLabel: string; serverTime?: number; busy: boolean; error: string }>();
defineEmits<{ go: [] }>();
const now = useServerClock(computed(() => props.serverTime));
const journey = computed(() => props.current.journey);
const position = computed(() => {
  const path = journey.value;
  if (!path) return props.current.position;
  const fraction = Math.max(0, Math.min(1, (now.value - path.started_at) / (path.arrives_at - path.started_at)));
  return { x: path.from.x + (path.to.x - path.from.x) * fraction, y: path.from.y + (path.to.y - path.from.y) * fraction };
});
const distance = computed(() => position.value && journey.value ? Math.hypot(props.destination.position.x - position.value.x, props.destination.position.y - position.value.y) : props.destination.distance_m);
const estimate = computed(() => journey.value ? Math.max(1, Math.ceil(distance.value / props.destination.speed_m_s)) : props.destination.duration_seconds);
const metres = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
function lengthLabel(m: number) {
  return m >= 1000 ? `${metres.format(m / 1000)} км` : `${metres.format(m)} м`;
}
function duration(seconds: number) {
  if (seconds < 60) return `${seconds} с`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} мин ${seconds % 60} с` : `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`;
}
</script>
<template lang="pug">
section.world-travel(aria-label="Перемещение персонажа")
  p(v-if="position") Координаты: {{ metres.format(position.x) }}, {{ metres.format(position.y) }} м · Скорость {{ metres.format(current.speed_m_s ?? destination.speed_m_s) }} м/с
  p(v-if="journey") Цель — #[router-link(:to="`/world/nodes/${journey.target_node_id}`") {{ journey.target_node_id === destination.node_id ? destinationLabel : 'объект №' + journey.target_node_id }}] · {{ duration(Math.max(0, journey.arrives_at - now)) }} до прибытия
  p(v-else-if="current.node_id && current.node_id !== destination.node_id") Сейчас в #[router-link(:to="`/world/nodes/${current.node_id}`") объекте №{{ current.node_id }}]
  template(v-if="current.node_id !== destination.node_id && journey?.target_node_id !== destination.node_id")
    span До «{{ destinationLabel }}» · {{ lengthLabel(distance) }} · {{ duration(estimate) }}
    n-button(size="small" :loading="busy" @click="$emit('go')") {{ journey ? 'Изменить маршрут' : 'Идти сюда' }}
  p(v-if="error" role="alert") {{ error }}
</template>
<style scoped>
.world-travel { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem 1rem; font-variant-numeric: tabular-nums; }
.world-travel p { margin: 0; }
</style>
