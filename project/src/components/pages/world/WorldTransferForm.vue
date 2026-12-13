<script setup lang="ts">
import { computed, ref } from 'vue';
import { investmentAmount } from '@/entities/world/credits';

const props = defineProps<{ label: string; icon: string; disabled: boolean }>();
const emit = defineEmits<{ transfer: [value: { amount: string; purpose: string }] }>();
const amount = ref(''), purpose = ref('На развитие');
const credits = computed(() => {
  if (!/^[1-9]\d{0,14}$/.test(amount.value)) return '';
  try { return investmentAmount(amount.value); } catch { return ''; }
});
function inputValue(event: Event) { return (event.target as HTMLInputElement).value; }
function submit() {
  if (props.disabled || !credits.value || !purpose.value.trim()) return;
  emit('transfer', { amount: credits.value, purpose: purpose.value.trim() });
}
</script>
<template lang="pug">
form.transfer-form(:aria-label="label" @submit.prevent="submit")
  input.transfer-amount(type="number" min="1" max="900000000000000" step="1" inputmode="numeric" placeholder="Сумма" aria-label="Сумма в кредитах" title="Сумма в целых кредитах" required :disabled="disabled" :value="amount" @input="amount = inputValue($event)")
  input.transfer-comment(:value="purpose" @input="purpose = inputValue($event)" type="text" maxlength="255" placeholder="Комментарий" aria-label="Комментарий" title="Назначение перевода" required :disabled="disabled")
  button(type="submit" :title="label" :aria-label="label" :disabled="disabled || !credits || !purpose.trim()")
    font-awesome-icon(:icon="icon" aria-hidden="true")
</template>
<style scoped>
.transfer-form { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; min-width: 0; }
.transfer-form input, .transfer-form button { box-sizing: border-box; height: 2rem; min-width: 0; border: 1px solid var(--border); border-radius: .4rem; background: var(--bg-surface); color: var(--text); font: inherit; font-size: .85rem; }
.transfer-form input { padding: .2rem .45rem; }
.transfer-amount { flex: 0 1 5.5rem; width: 5.5rem; }
.transfer-comment { flex: 1 1 7rem; width: 7rem; }
.transfer-form button { width: 2.2rem; color: var(--primary); cursor: pointer; }
.transfer-form button:disabled { opacity: .45; cursor: default; }
.transfer-form :focus-visible { outline: 2px solid var(--primary); outline-offset: 1px; }
</style>
