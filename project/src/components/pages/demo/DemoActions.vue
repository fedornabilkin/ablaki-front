<script setup lang="ts">
import { computed } from 'vue';
import { canForge, canSmelt, cargo, sites, type Demo, type Resource } from '@/entities/demo/node';

const props = defineProps<{ demo: Demo; now: number }>();
const emit = defineEmits<{
  select: [place: number];
  craft: [item: 'bar' | 'pick']; quantity: [amount: number]; ship: [port: Resource];
}>();
const resources = [0, 1] as const;
const order = computed(() => cargo[props.demo.selected === 1 ? 1 : 0]);
</script>
<template lang="pug">
section.pane.controls(v-if="demo.variant === 'workshop'" aria-label="Изготовление предметов")
  .line
    h2 Кузница
    span.note {{ demo.pick ? 'Кирка · добыча ×2' : 'Добыча вручную' }}
  .gather
    button(v-for="i in resources" :key="i" @click="emit('select', i)")
      font-awesome-icon(:icon="sites.workshop[i].icon" aria-hidden="true")
      | {{ i ? 'Руда +' + (demo.pick ? 4 : 2) : 'Дерево +2' }}
  .recipe
    span.tile
      font-awesome-icon(icon="cube" aria-hidden="true")
    div
      b Слиток меди
      p.note 2 руды · 1 дерево
    button(:disabled="!canSmelt(demo)" @click="emit('craft', 'bar')") Плавить
  .recipe
    span.tile
      font-awesome-icon(icon="hammer" aria-hidden="true")
    div
      b Медная кирка
      p.note 2 слитка · 2 дерева
    button.primary(:disabled="!canForge(demo)" @click="emit('craft', 'pick')") {{ demo.pick ? 'Готово' : 'Ковать' }}
  p.note {{ demo.pick ? 'Нажмите на жилу. Теперь один удар приносит 4 руды.' : 'Соберите материалы на карте. Кирка удвоит добычу руды.' }}
section.pane.controls(v-else aria-label="Торговля между островами")
  .line
    h2 {{ demo.selected === 2 ? 'Свой причал' : 'Торговые пути' }}
    span.note Рейсы · {{ demo.delivered }}
  .exchange-head.note
    span Порт и груз
    span Цена
    span Продажа
  button.trade(v-for="i in resources" :key="i" :class="{ chosen: demo.selected === i }" :aria-pressed="demo.selected === i" :disabled="!!demo.voyage" @click="emit('select', i)")
    span
      b {{ cargo[i].to }}
      small {{ cargo[i].title }} · {{ cargo[i].seconds }} с
    span {{ cargo[i].buy }} Cr
    strong {{ cargo[i].sell }} Cr
  template(v-if="demo.voyage")
    .line
      b В пути · {{ cargo[demo.voyage.port].to }}
      span {{ demo.voyage.arrival - now }} с
    .meter
      i(:style="{ width: 100 * (1 - (demo.voyage.arrival - now) / cargo[demo.voyage.port].seconds) + '%' }")
  p.note(v-else-if="demo.selected === 2") Выберите порт. На причале закупим товар, а после доставки получим выручку.
  template(v-else)
    .line
      .counter
        button(aria-label="Уменьшить груз" :disabled="demo.quantity <= 1" @click="emit('quantity', -1)") −
        b {{ demo.quantity }}
        button(aria-label="Увеличить груз" :disabled="demo.quantity >= 5" @click="emit('quantity', 1)") +
      span Прибыль #[strong +{{ demo.quantity * (order.sell - order.buy) }} Cr]
    button.primary(:disabled="demo.coins < order.buy * demo.quantity" @click="emit('ship', demo.selected === 1 ? 1 : 0)")
      font-awesome-icon(icon="anchor" aria-hidden="true")
      | Отправить за {{ demo.quantity * order.buy }} Cr
</template>
<style scoped lang="scss">
.controls { display: grid; gap: .625rem; }
.recipe, .trade {
  border-radius: var(--control-radius); border: 1px solid var(--border); background: var(--bg-surface-2);
}
.counter { display: flex; align-items: center; }
.counter b { min-width: 1.75rem; text-align: center; }
.counter button { padding: 0; width: 2.75rem; font-size: 1.2rem; background: var(--bg-base); }
strong { color: #a4d6a5; }
.gather { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; }
.gather button { padding: 0 .375rem; }
.recipe { display: grid; align-items: center; grid-template-columns: auto 1fr auto; gap: .625rem; padding: .625rem; }
.tile { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; background: #422d21; border-radius: var(--control-radius); font-size: 1.15rem; }
.trade, .exchange-head { display: grid; text-align: right; grid-template-columns: 1fr 4rem 5rem; padding-inline: .75rem; gap: .375rem; }
.trade { padding-block: .5rem; font-weight: 500; }
.trade span:first-child, .exchange-head span:first-child { text-align: left; }
.trade small { display: block; font-size: .75rem; color: var(--text-muted); }
.trade.chosen, .chosen { background: var(--primary-soft); border-color: #b55f1e; }
@media (max-width: 23rem) {
  .recipe { grid-template-columns: 1fr auto; }
  .tile { display:none; }
  .counter b { min-width: 1.375rem; }
  .trade, .exchange-head { grid-template-columns: 1fr 3rem 4rem; padding-inline: .5rem; }
}
</style>
