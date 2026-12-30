<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import { stallGoods } from '@/services/api/worldMarket';
import type { Stall } from '@/entities/world/marketStalls';
import { formatExactCredits as cr } from '@/entities/world/credits';
import ItemArt from '@/components/ItemArt.vue';
import { useBudgetBalance } from '@/store/budgets';
const props = defineProps<{ nodeId: number; stall: Stall; owner: number; session: number; revision: number; budget?: boolean }>();
const goods = shallowRef<Awaited<ReturnType<typeof stallGoods>>>();
const error = shallowRef(false);
const { balances } = useBudgetBalance(() => props.session, () => props.budget && props.owner ? props.nodeId : null);
watch(() => [props.nodeId, props.owner, props.session, props.revision], async (_, __, cleanup) => {
  const controller = new AbortController();
  cleanup(() => controller.abort());
  error.value = false;
  goods.value = undefined;
  try {
    const result = await stallGoods(props.nodeId, !!props.owner, controller.signal);
    if (!controller.signal.aborted) goods.value = result;
  } catch { if (!controller.signal.aborted) error.value = true; }
}, { immediate: true });
const items = computed(() => goods.value?.items.filter(i => i.category === props.stall.code));
</script>
<template lang="pug">
section.stand(aria-live="polite" :aria-label="stall.name")
  strong {{ stall.name }}
  small(v-if="balances && budget") Общий бюджет рынка · {{ cr(balances.budget) }} Cr
  small(v-if="goods?.reserve") На выкуп у всех лавок · {{ cr(goods.reserve) }} Cr
  p(v-if="error") Не удалось проверить остатки. Откройте лавку ещё раз.
  p(v-else-if="!items") Проверяем товары…
  ul(v-else-if="items.length")
    li(v-for="item in items" :key="item.item_code")
      item-art(:code="item.item_code")
      span {{ item.name }} × {{ item.quantity }}
  p(v-else-if="goods?.categories?.includes(stall.code)") Свободного сырья нет. Проверьте после поставки.
  p(v-else) Для категории нет сырья с действующей ценой. Выберите другую лавку.
</template>
<style scoped>
.stand { display:grid; gap:6px; margin-block:.5rem; }
strong { color:var(--primary); }
ul { display:flex; flex-wrap:wrap; gap:.5rem; padding:0; margin:0; }
li { display:grid; width:5rem; justify-items:center; text-align:center; font-size:.8rem; }
</style>
