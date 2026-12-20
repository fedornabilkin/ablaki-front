<script setup lang="ts">
import { computed } from 'vue';
import { available, canBuild, canForge, canSmelt, cargo, shift, sites, type Demo, type Resource } from '@/entities/demo/node';

const props = defineProps<{ demo: Demo; now: number }>();
const emit = defineEmits<{
  select: [place: number]; assign: [place: Resource, delta: -1 | 1]; build: [];
  craft: [item: 'bar' | 'pick']; quantity: [amount: number]; ship: [port: Resource];
}>();
const resources = [0, 1] as const;
const order = computed(() => cargo[props.demo.selected === 1 ? 1 : 0]);
const progress = computed(() => props.demo.nextYield ? 100 * (1 - (props.demo.nextYield - props.now) / shift) : 0);
</script>
<template lang="pug">
section.pane.controls(v-if="demo.variant === 'settlement'" aria-label="Управление поселением")
  .line
    h2 Работники
    span.note Свободно {{ available(demo) }} из {{ demo.house ? 4 : 3 }}
  .workplace(v-for="i in resources" :key="i" :class="{ chosen: demo.selected === i }")
    button.pick(@click="emit('select', i)" :aria-pressed="demo.selected === i")
      font-awesome-icon(:icon="sites.settlement[i].icon" aria-hidden="true")
      | {{ sites.settlement[i].label }}
      span.note +{{ demo.workers[i] }} / {{ shift }} с
    .counter
      button(:aria-label="'Снять работника · ' + sites.settlement[i].label" :disabled="!demo.workers[i]" @click="emit('assign', i, -1)") −
      b {{ demo.workers[i] }}
      button(:aria-label="'Назначить работника · ' + sites.settlement[i].label" :disabled="!available(demo)" @click="emit('assign', i, 1)") +
    .meter(v-if="demo.workers[i]" aria-hidden="true")
      i(:style="{ width: progress + '%' }")
  .project(:class="{ chosen: demo.selected === 2 }")
    .line
      b {{ demo.house ? 'Дом построен' : 'Жилой дом' }}
      span.note +1 работник
    .cost(v-if="!demo.house")
      span(:class="{ ready: demo.wood >= 8 }")
        font-awesome-icon(icon="tree" aria-hidden="true")
        | {{ demo.wood }} / 8
      span(:class="{ ready: demo.stone >= 4 }")
        font-awesome-icon(icon="mountain" aria-hidden="true")
        | {{ demo.stone }} / 4
    button.primary(v-if="!demo.house" :disabled="!canBuild(demo)" @click="emit('build')")
      font-awesome-icon(icon="house" aria-hidden="true")
      | Построить дом
    p.note(v-else) Распределите четвёртого работника между участками.
section.pane.controls(v-else-if="demo.variant === 'workshop'" aria-label="Изготовление предметов")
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
.workplace, .project, .recipe, .trade {
  border-radius: var(--control-radius); border: 1px solid var(--border); background: var(--bg-surface-2);
}
.workplace { display: flex; align-items: center; position: relative; overflow: hidden; min-height: 3.75rem; justify-content: space-between; padding-right: .375rem; }
.pick { flex: 1; display: grid; grid-template-columns: 1.25rem 1fr; gap: 0 .5rem; justify-items: start; padding: 0 .65rem; background: none; border: 0; }
.pick svg { grid-row: span 2; }
.pick .note { font-variant-numeric: tabular-nums; }
.counter { display: flex; align-items: center; }
.counter b { min-width: 1.75rem; text-align: center; }
.counter button { padding: 0; width: 2.75rem; font-size: 1.2rem; background: var(--bg-base); }
.workplace .meter { position: absolute; inset: auto 0 0; }
.project { display: grid; padding: .75rem; gap: .625rem; }
.cost, .cost span { display: flex; gap: .5rem; align-items: center; }
.cost { color: var(--text-muted); gap: 1.25rem; font-variant-numeric: tabular-nums; }
.ready, strong { color: #a4d6a5; }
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
  .pick { padding: 0 .375rem; gap: 0 .25rem; }
  .counter b { min-width: 1.375rem; }
  .trade, .exchange-head { grid-template-columns: 1fr 3rem 4rem; padding-inline: .5rem; }
}
</style>
