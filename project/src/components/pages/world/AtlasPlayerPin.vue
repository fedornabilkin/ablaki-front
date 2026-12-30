<script setup lang="ts">
import { computed } from 'vue';
import { faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { useServerClock } from '@/hooks/useServerClock';
import type { CharacterLocation } from '@/services/api/worldPresence';

const props = defineProps<{ location: CharacterLocation; serverTime?: number }>();
const now = useServerClock(computed(() => props.serverTime));
const label = computed(() => {
  const { journey, node_name, position, map_path } = props.location;
  if (!journey) {
    return node_name && (!map_path || map_path.length) ? 'Вы · ' + node_name : '';
  }
  // Physical metres do not translate to a local cell on every map. In transit
  // use the same server timing as the journey panel, never the destination pin.
  if (!journey.target_node_name || !position || props.serverTime === undefined) return 'В пути';
  if (now.value >= journey.arrives_at) return 'Уточняем позицию';
  const part = Math.max(0, (now.value - journey.started_at) / (journey.arrives_at - journey.started_at));
  const { from, to } = journey;
  const x = Math.round(from.x + (to.x - from.x) * part);
  const y = Math.round(from.y + (to.y - from.y) * part);
  return 'В пути · ' + x + ', ' + y + ' м';
});
</script>

<template lang="pug">
.player-pin(v-if="label" :aria-label="label" role="img")
  span
    font-awesome-icon(:icon="location.journey ? 'clock' : faLocationDot" aria-hidden="true")
    b {{ label }}
</template>

<style scoped>
.player-pin { position:absolute; z-index:1; pointer-events:none; top:.7rem; left:4.65rem; right:2.85rem; display:flex; justify-content:center; }
.player-pin span { display:flex; align-items:center; gap:5px; padding:5px 6px; min-width:0; border:1px solid #77f3c7;
  border-radius:12px; color:#86ffcd; background:#071a16ed; box-shadow:0 2px 6px #0008; font-size:12px; }
b { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
</style>
