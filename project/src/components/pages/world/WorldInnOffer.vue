<script setup lang="ts">
import type { loadNights } from '@/services/api/worldNights';
import WorldCredits from './WorldCredits.vue';

defineProps<{ offer: NonNullable<Awaited<ReturnType<typeof loadNights>>['publicInn']> }>();
</script>
<template lang="pug">
p.inn-offer
  router-link(:to="'/world/atlas/' + offer.node") Общественный ночлег →
  span #[world-credits(:value="offer.price" exact)] за ночь · свободно {{ offer.free }} из {{ offer.capacity }}
  strong(v-if="offer.booked") Ваше место оплачено
  strong(v-else-if="!offer.free") Свободных мест нет
  strong(v-else-if="offer.available === false") Недостаточно средств на ночлег
  small(v-else-if="offer.aid?.status === 'available'") С вас #[world-credits(:value="offer.aid.personal" exact)] · район #[world-credits(:value="offer.aid.share" exact)] при заселении
  small(v-else) Без своего жилья место оплачивается ночью в самом ночлеге, если оно ещё свободно.
</template>
<style scoped>
.inn-offer { display: grid; gap: .25rem; overflow-wrap: anywhere; }
</style>
