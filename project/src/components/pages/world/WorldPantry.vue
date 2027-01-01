<script setup lang="ts">
import { ref } from 'vue';
import { NButton } from 'naive-ui';
import WorldCountdown from './WorldCountdown.vue';
import WorldHelpHint from './WorldHelpHint.vue';
import { formatExactCredits as cr } from '@/entities/world/credits';
import type { Pantry, PantryAction } from '@/services/api/worldPantry';

defineProps<{ shelf: Pantry; disabled: boolean; now: number; open: boolean; serverTime: number }>();
defineEmits<{ act: [action: PantryAction, token: string, keep?: number]; refresh: [] }>();
const keep = ref(1);
function deadline(until: number) {
  return new Date(until * 1000).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
}
const reasons: Record<string,string> = {
  CARGO_CHANGED: 'Условия изменились. Снимите резерв и проверьте партию.',
  CARGO_BUSY: 'Сначала завершите путь или работу.',
  IN_TRANSIT: 'Морковь в пути.',
  NO_ROUTE: 'Нет прямого пути. Подойдите к столовой через стоянку.',
  TOO_LATE: 'Морковь испортится до конца сушки.',
  SOURCE_SHORT: 'Нужна свежая морковь с чеками мини-склада в рюкзаке.',
  FRESH_RESERVE: 'Свежий урожай нужен жителям района.',
  MARKET_CLOSED: 'Рынок закрыт.', DISTANT_SOURCE: 'Нужен местный урожай.',
  EARNINGS_SHORT: 'Не хватает подтверждённого заработка.',
  PROTECTED_CASH: 'Оставьте на три блюда и ещё 7 Cr.',
  INACTIVE_SLOT: 'Переложите морковь в активные ячейки.',
  NO_SPACE: 'Освободите четыре места.'
};
</script>
<template lang="pug">
details.pantry
  summary Сухой запас · {{ shelf.count }} / {{ shelf.capacity }}
  .pantry-body
    .line
      strong Сушка · 10 → 4
      world-help-hint(label="Как работает кладовая")
        p Принесите 10 оплаченных свежих морковок в столовую. На сушку уходит 3 игровые минуты, на местную покупку — 2. Оставайтесь здесь до подтверждения.
        p В пути стопки с грузом остаются в рюкзаке. Их нельзя тратить до начала сушки или снятия резерва. Смена маршрута освобождает груз. Срок хранения не меняется.
        p Сушка не списывает деньги повторно. Лимит — треть заработка. Четыре порции хранятся здесь до 365 игровых суток. Первыми расходуются те, у которых раньше истекает срок.
        p Продажа добровольная, по себестоимости. Покупка не продлевает срок хранения. Питание доступно в часы работы кухни.
      n-button(size="small" :disabled="disabled" @click="$emit('refresh')") Обновить
    template(v-if="shelf.job")
      span {{ shelf.job.intent === 'dry' ? 'Сушка · уже оплачено' : 'К покупке · 1 шт.' }} {{ cr(shelf.job.price) }} Cr
      .line
        world-countdown(v-if="now < shelf.job.readyAt" :until="shelf.job.readyAt" :server-time="serverTime")
        n-button(v-else type="primary" :disabled="disabled" @click="$emit('act','finish',shelf.job.token)") {{ shelf.job.intent === 'dry' ? 'Списать 10 и получить 4' : 'Оплатить ' + cr(shelf.job.price) + ' Cr' }}
        n-button(:disabled="disabled" @click="$emit('act','cancel',shelf.job.token)") Отменить
    template(v-else-if="shelf.dry")
      template(v-if="shelf.cargo && shelf.cargo.state !== 'offer'")
        .line(role="status")
          template(v-if="shelf.cargo.state === 'walking'")
            span В пути · 10 шт.
            world-countdown(v-if="now < shelf.cargo.arrivesAt" :until="shelf.cargo.arrivesAt" :server-time="serverTime")
          span(v-else) {{ shelf.cargo.state === 'arrived' ? 'В столовой · 10 шт.' : 'Маршрут изменился' }}
        span Груз в рюкзаке · годен до {{ deadline(shelf.cargo.expiresAt) }}
        n-button(:disabled="disabled" @click="$emit('act','cancel',shelf.cargo.token)") Снять резерв
        small(v-if="shelf.cargo.state === 'walking'") Снятие резерва не прервёт путь.
      span(v-if="shelf.dry.problem && shelf.dry.problem !== 'IN_TRANSIT'") {{ shelf.dry.roots }} / 10 · {{ reasons[shelf.dry.problem] || 'Сейчас сушка недоступна.' }}
      template(v-else-if="shelf.dry.terms && shelf.dry.price")
        span За морковь оплачено {{ cr(shelf.dry.price) }} Cr
        template(v-if="shelf.cargo?.state === 'offer'")
          span Годна до {{ deadline(shelf.cargo.expiresAt) }}
          n-button(:disabled="disabled || now >= shelf.cargo.expiresAt" @click="$emit('act','carry',shelf.cargo.token)") Отнести на сушку · {{ shelf.cargo.seconds }} с
        n-button(v-else :disabled="disabled || (!!shelf.cargo && now >= shelf.cargo.expiresAt)" @click="$emit('act','dry',shelf.dry.terms)") Начать сушку
      template(v-if="(!shelf.cargo || shelf.cargo.state === 'offer') && shelf.offer && now < shelf.offer.expiresAt && shelf.space")
        span Местная порция · годна
          span(v-if="shelf.offer.expiresAt - now >= 86400")  до {{ deadline(shelf.offer.expiresAt) }}
          span(v-else)  ещё #[world-countdown(:until="shelf.offer.expiresAt" :server-time="serverTime")]
        n-button(:disabled="disabled" @click="$emit('act','buy',shelf.offer.token)") К покупке · {{ cr(shelf.offer.price) }} Cr
    template(v-if="shelf.first && now < shelf.first.expiresAt")
      span Моя порция · {{ cr(shelf.first.price) }} Cr · годна
        span(v-if="shelf.first.expiresAt - now >= 86400")  до {{ deadline(shelf.first.expiresAt) }}
        span(v-else)  ещё #[world-countdown(:until="shelf.first.expiresAt" :server-time="serverTime")]
      n-button(v-if="open" :disabled="disabled" @click="$emit('act','eat',shelf.first.token)") Съесть одну
      n-button(v-if="shelf.first.listed" :disabled="disabled" @click="$emit('act','withdraw',shelf.first.token)") Снять с продажи
      .line(v-else-if="shelf.first.resell && shelf.count > 1")
        label Оставить себе
          select(v-model.number="keep" aria-label="Минимум порций для себя")
            option(v-for="n in Math.min(3, shelf.count - 1)" :key="n" :value="n") {{ n }}
        n-button(:disabled="disabled || keep >= shelf.count" @click="$emit('act','list',shelf.first.token,keep)") Выставить 1 шт.
details.community.pantry(v-if="shelf.reserve")
  summary Общественный запас · {{ shelf.reserve.roots / 2 }} порц.
  .pantry-body
    .line
      span На закупку · {{ cr(shelf.reserve.liquid) }} Cr
      world-help-hint(label="Как пополняется общественный запас")
        p Столовая откладывает до 1% новых поступлений за блюда после проверки расходов и свободных денег.
        p Для сдачи принесите две свежие моркови одного сбора с чеками мини-склада. Цена ограничена стоимостью покупки и ценой каталога. В районе останется минимум по две моркови на жителя.
        p Стоимость съеденной порции возвращается в запас. Срок хранения считают от сбора урожая.
      n-button(size="small" :disabled="disabled" @click="$emit('refresh')") Обновить
    span(v-if="shelf.job || (shelf.cargo && shelf.cargo.state !== 'offer')") Завершите или отмените заказ в кладовой.
    template(v-else)
      template(v-if="shelf.reserve.order && now < shelf.reserve.order.expiresAt")
        span Морковь · годна до {{ deadline(shelf.reserve.order.expiresAt) }}
        n-button(:disabled="disabled" @click="$emit('act','deliver',shelf.reserve.order.token)") Сдать 2 шт. · +{{ cr(shelf.reserve.order.price) }} Cr
      span(v-else-if="!shelf.reserve.roots") {{ shelf.reserve.liquid === '0.0000' ? 'Пока нет средств на закупку.' : 'Сейчас нет доступной закупки.' }}
      template(v-if="shelf.reserve.meal && now < shelf.reserve.meal.expiresAt")
        span Порция · годна до {{ deadline(shelf.reserve.meal.expiresAt) }}
        n-button(:disabled="disabled || !open" @click="$emit('act','serve',shelf.reserve.meal.token)") Поесть · −{{ cr(shelf.reserve.meal.price) }} Cr
      span(v-else-if="shelf.reserve.meal") Срок истёк. Обновите запас.
</template>
<style scoped>
.pantry { min-width: 0; border-block-start: 1px solid var(--border); font-size: .9rem; }
summary { padding: .7rem 0; cursor: pointer; font-weight: 600; }
.pantry-body { display: grid; justify-items: start; gap: .55rem; overflow-wrap: anywhere; }
.line { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem; }
select { min-height: 2.5rem; margin-left: .4rem; color: inherit; background: var(--bg-base); }
.pantry-body :deep(.n-button) { max-width: 100%; min-height: 2.5rem; white-space: normal; }
</style>
