<script setup lang="ts">
import { computed } from 'vue';
import { NButton } from 'naive-ui';
import WorldCountdown from './WorldCountdown.vue';
import WorldHelpHint from './WorldHelpHint.vue';
import { formatExactCredits as cr } from '@/entities/world/credits';
import type { Freight } from '@/services/api/worldFreight';
import type { PantryAction } from '@/services/api/worldPantry';

const props = defineProps<{ freight: Freight; disabled: boolean; now: number; open: boolean; serverTime: number }>();
defineEmits<{ act: [action: PantryAction, token: string]; refresh: [] }>();
const trip = computed(() => props.freight.trip);
const meal = computed(() => props.freight.meal);
const time = (until: number) => new Date(until * 1000).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
</script>

<template lang="pug">
section.freight(aria-label="Доставка между поселениями")
  .line
    strong Межрайонная доставка
    world-help-hint(label="Как оплачивается рейс")
      p Перевозчик открывает рейс из столовой бота в выбранную кухню другого поселения. На сбор заказов есть 15 минут. После последнего заказа погрузка занимает 3 игровые минуты.
      p На рейс можно заказать две порции, по одной на жителя. Первый покупатель резервирует полную стоимость дороги. Если поедут две порции, второй покупатель возместит первому половину тарифа при доставке.
      p До отправления можно отменить заказ. Отмена первого заказа отменяет весь рейс. При срыве пути деньги вернутся, срок хранения еды не продлится.
    n-button(size="small" :disabled="disabled" @click="$emit('refresh')") Обновить рейс
  template(v-if="trip")
    span {{ (trip.distance / 1000000).toFixed(2) }} км · {{ Math.ceil(trip.seconds / 60) }} мин · рейс {{ cr(trip.fee) }} Cr
    span(v-if="trip.dispatch") За доставку одной или двух порций в эту кухню вы получите {{ cr(trip.fee) }} Cr.
    n-button(v-if="trip.dispatch" size="small" :disabled="disabled" @click="$emit('act','dispatch',trip.dispatch)") Открыть рейс
    template(v-if="trip.until")
      .line(role="status")
        span {{ trip.quantity }} / 2 · {{ trip.state === 'walking' ? 'В пути' : 'Сбор заказов' }}
        world-countdown(v-if="now < trip.until" :until="trip.until" :server-time="serverTime")
        span(v-else) Проверяем итог
      span(v-if="trip.held") В резерве {{ cr(trip.held) }} Cr
      template(v-if="trip.order && now < trip.until")
        span Порция {{ cr(trip.order.price) }} Cr · дорога {{ cr(trip.order.fare) }} Cr
        small Годна до {{ time(trip.order.expiresAt) }}
        n-button(size="small" type="primary" :disabled="disabled" @click="$emit('act','book',trip.order.token)") Заказать за {{ cr(trip.order.total) }} Cr
      .line(v-if="trip.readyAt && now < trip.readyAt")
        span Погрузка
        world-countdown(:until="trip.readyAt" :server-time="serverTime")
      .line
        n-button(v-if="trip.haul && now < trip.until" size="small" type="primary" :disabled="disabled" @click="$emit('act','haul',trip.haul)") Отправиться
        n-button(v-if="trip.recall" size="small" :disabled="disabled" @click="$emit('act','recall',trip.recall)") {{ trip.carrier ? 'Отменить рейс' : 'Отменить заказ' }}
  template(v-if="meal && meal.expiresAt > now")
    span Доставлено · годно до {{ time(meal.expiresAt) }}
    n-button(size="small" :disabled="disabled || !open" @click="$emit('act','unpack',meal.token)") Съесть порцию
</template>

<style scoped>
.freight { display: grid; gap: .45rem; justify-items: start; padding-block: .6rem; font-size: .9rem; min-width: 0; }
.line { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
</style>
