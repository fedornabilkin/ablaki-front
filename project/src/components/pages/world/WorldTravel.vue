<script setup lang="ts">
import AppTextHint from '@/components/AppTextHint.vue';
import { computed } from 'vue';
import { NButton } from 'naive-ui';
import { worldNeutralButtonTheme } from '@/entities/world/theme';
import { useServerClock } from '@/hooks/useServerClock';
import type { CharacterLocation, Destination } from '@/services/api/worldPresence';

const props = defineProps<{ current: CharacterLocation; destination: Destination; destinationLabel: string; serverTime?: number; busy: boolean; error: string; notice?: boolean }>();
defineEmits<{ go: [] }>();
const now = useServerClock(computed(() => props.serverTime));
const journey = computed(() => props.current.journey);
const arrivingHere = computed(() => journey.value?.target_node_id === props.destination.node_id);
const targetName = computed(() => journey.value?.target_node_id === props.destination.node_id ? props.destinationLabel : journey.value?.target_node_name);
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
  if (minutes < 60) return seconds % 60 ? `${minutes} мин ${seconds % 60} с` : `${minutes} мин`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours} ч ${minutes % 60} мин` : `${hours} ч`;
}
</script>
<template lang="pug">
section.world-travel(aria-label="Перемещение персонажа")
  app-text-hint(v-if="!notice && position" label="Координаты персонажа" v-slot="{ events }")
    span.metric(tabindex="0" v-on="events")
      font-awesome-icon(icon="crosshairs" aria-label="Координаты персонажа" role="img")
      | {{ metres.format(position.x) }}, {{ metres.format(position.y) }} м
  app-text-hint(v-if="!notice && position" label="Скорость движения" v-slot="{ events }")
    span.metric(tabindex="0" v-on="events")
      font-awesome-icon(icon="shoe-prints" aria-label="Скорость движения" role="img")
      | {{ metres.format(current.speed_m_s ?? destination.speed_m_s) }} м/с
  template(v-if="journey && !notice")
    app-text-hint(v-if="targetName" label="Пункт назначения" v-slot="{ events }")
      router-link.metric(:to="'/world/nodes/' + journey.target_node_id" v-on="events")
        font-awesome-icon(icon="flag" aria-label="Пункт назначения" role="img")
        | {{ targetName }}
    app-text-hint(label="До прибытия" v-slot="{ events }")
      span.metric(tabindex="0" v-on="events")
        font-awesome-icon(icon="clock" aria-label="До прибытия" role="img")
        | {{ duration(Math.max(0, journey.arrives_at - now)) }}
  app-text-hint(v-else-if="!notice && current.node_id === destination.node_id" label="Местонахождение персонажа" v-slot="{ events }")
    span.metric(tabindex="0" v-on="events")
      font-awesome-icon(icon="map" aria-label="Местонахождение персонажа" role="img")
      | {{ destinationLabel }}
  app-text-hint(v-else-if="!notice && current.node_id && current.node_name" label="Местонахождение персонажа" v-slot="{ events }")
    router-link.metric(:to="'/world/nodes/' + current.node_id" v-on="events")
      font-awesome-icon(icon="map" aria-label="Местонахождение персонажа" role="img")
      | {{ current.node_name }}
  template(v-if="destination.via")
    span.metric Через {{ destination.via.name }} · {{ lengthLabel(destination.via.distance_m) }} · {{ duration(destination.via.duration_seconds) }}
    n-button(size="small" :theme-overrides="worldNeutralButtonTheme" :loading="busy" :disabled="busy" @click="$emit('go')")
      | Идти до площадки
  p(v-else-if="destination.blocked && journey" role="status") В пути{{ targetName ? ' · ' + targetName : '' }} · {{ duration(Math.max(0, journey.arrives_at - now)) }}
  p(v-else-if="destination.passage_blocked" role="status") Нет доступного прохода. Проверьте вход и исследование клеток по обе стороны.
  p(v-else-if="destination.blocked" role="status") На прямом пути есть неисследованные клетки уровня 6. Сначала исследуйте проход.
  template(v-else-if="current.node_id !== destination.node_id && (notice || !arrivingHere)")
    app-text-hint(:label="'Расстояние до «' + destinationLabel + '»'" v-slot="{ events }")
      span.metric(tabindex="0" v-on="events")
        font-awesome-icon(icon="compass" :aria-label="'Расстояние до «' + destinationLabel + '»'" role="img")
        | {{ lengthLabel(distance) }}
    app-text-hint(:label="'Время пути до «' + destinationLabel + '»'" v-slot="{ events }")
      span.metric(tabindex="0" v-on="events")
        font-awesome-icon(icon="clock" aria-label="Время пути" role="img")
        | {{ duration(arrivingHere && journey ? Math.max(0, journey.arrives_at - now) : estimate) }}
    n-button(v-if="!arrivingHere" size="small" :theme-overrides="worldNeutralButtonTheme" :class="{ 'travel-icon': !notice }" :loading="busy" :disabled="busy" :title="journey ? 'Изменить маршрут' : 'Идти сюда'" :aria-label="journey ? 'Изменить маршрут' : 'Идти к объекту «' + destinationLabel + '»'" @click="$emit('go')")
      template(#icon)
        font-awesome-icon(icon="person-walking" aria-hidden="true")
      span(v-if="notice") {{ journey ? 'Изменить маршрут' : 'Идти к объекту' }}
    span.metric(v-else)
      font-awesome-icon(icon="person-walking" aria-hidden="true")
      | В пути
    span.pack-hint(v-if="!arrivingHere && estimate > 20 * 60")
      font-awesome-icon(icon="bag-shopping" aria-hidden="true")
      | Освободите несколько мест в рюкзаке для находок по пути туда и обратно.
  p(v-if="error" role="alert") {{ error }}
</template>
<style scoped>
.world-travel { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem 1rem; font-variant-numeric: tabular-nums; }
.travel-icon { width: 2.75rem; padding: 0; }
.travel-icon :deep(.n-button__icon) { margin: 0; }
.pack-hint { display: flex; align-items: baseline; gap: .45rem; flex-basis: 100%; }
.world-travel p { margin: 0; }
.metric { min-width: 0; max-width: 100%; overflow-wrap: anywhere; display: inline-flex; align-items: center; gap: .35rem; }
.metric svg { flex: none; color: var(--text-muted); }
</style>
