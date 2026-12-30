<script setup lang="ts">
import { computed } from 'vue';
import { formatAccountNumber } from '@/services/api/header';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';
import { useBalancePulse } from '@/hooks/useBalancePulse';
import { formatExactCredits } from '@/entities/world/credits';
const props = defineProps<{ value: unknown; identity?: unknown; money?: boolean }>();
const pulse = useBalancePulse(() => props.money ? props.value : null, () => props.identity);
const animation = useAnimatedNumber(() => props.money ? null : props.value, () => props.identity);
const displayed = computed(() => props.money ? Number(props.value) : animation.displayed.value);
const direction = computed(() => props.money ? pulse.value : animation.direction.value);
const text = computed(() => props.money ? formatExactCredits(props.value) : formatAccountNumber(displayed.value));
const short = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumSignificantDigits: 3 });
const abbreviated = computed(() => displayed.value !== null && Math.abs(displayed.value) >= 10000
  ? short.format(displayed.value) : null);
</script>
<template lang="pug">
strong.animated-number(:class="direction")
  template(v-if="abbreviated")
    span.full {{ text }}
    span.short {{ abbreviated }}
  template(v-else) {{ text }}
</template>
<style scoped>
.animated-number { font-variant-numeric: tabular-nums; }
.short { display: none; }
@media (max-width: 30rem) {
  .full { display: none; }
  .short { display: inline; }
}
.increased { color: #79cc95; text-shadow: 0 0 .6rem #79cc9544; }
.decreased { color: var(--primary); text-shadow: 0 0 .6rem var(--primary-soft); }
</style>
<style scoped src="./balancePulse.css"></style>
