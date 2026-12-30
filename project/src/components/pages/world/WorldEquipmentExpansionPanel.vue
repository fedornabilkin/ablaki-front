<script setup lang="ts">
import { budgetRevision } from '@/store/budgets';
import WorldSectionHeading from './WorldSectionHeading.vue';
import WorldPanel from './WorldPanel.vue';
import WorldSlotGrid from './WorldSlotGrid.vue';
import WorldHelpHint from './WorldHelpHint.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import WorldPaymentSources from './WorldPaymentSources.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { discountedCredits } from '@/entities/world/credits';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton, NInputNumber, NSpin } from 'naive-ui';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import { loadEquipmentExpansion, previewEquipmentExpansion } from '@/services/api/worldEquipmentExpansion';
import { worldError } from '@/services/api/world';
const props = defineProps<{ nodeId: number; session: number; command: WorldCommandRunner }>();
const state = shallowRef<Awaited<ReturnType<typeof loadEquipmentExpansion>> | null>(null);
const quantity = ref<number | null>(1), topUp = ref(false), error = ref(''), loading = ref(false), calculating = ref(false), { busy, pending } = props.command;
const locked = computed(() => busy.value || Boolean(pending.value) || !state.value?.writable);
const price = computed(() => {
  const expansion = state.value?.expansion, count = quantity.value;
  if (!expansion || !count || !Number.isSafeInteger(count) || count < 1 || count > expansion.limit - expansion.unlocked) return null;
  return discountedCredits(expansion.places.filter(place => !place.unlocked).slice(0, count).map(place => place.price), count >= 3 ? 500 : 0);
});
let generation = 0, previewGeneration = 0, disposed = false;
function clear() { previewGeneration++; calculating.value = false; }
async function load() {
  const current = ++generation; clear(); state.value = null; loading.value = true; error.value = '';
  try { const result = await loadEquipmentExpansion(props.nodeId); if (!disposed && current === generation) state.value = result; }
  catch (cause) { if (!disposed && current === generation) error.value = worldError(cause); }
  finally { if (!disposed && current === generation) loading.value = false; }
}
watch(budgetRevision, load);
watch([() => props.nodeId, () => props.session], () => { quantity.value = 1; topUp.value = false; void load(); }, { immediate: true, flush: 'sync' });
watch([busy, quantity, topUp], clear, { flush: 'sync' });
async function preview() {
  if (locked.value || calculating.value || !price.value) return;
  const expectedPrice = price.value;
  clear(); const current = previewGeneration; calculating.value = true; error.value = '';
  try {
    const result = await previewEquipmentExpansion(props.nodeId, { quantity: quantity.value, top_up: topUp.value });
    if (disposed || current !== previewGeneration) return;
    if (result.payment.total !== expectedPrice) { error.value = 'Цена изменилась. Обновите места и проверьте стоимость.'; return; }
    await props.command.submit(`/nodes/${props.nodeId}/equipment-expand`, result.input, result.quote);
    if (!disposed && !pending.value && !props.command.error.value) void load();
  }
  catch (cause) { if (!disposed && current === previewGeneration) error.value = cause instanceof Error && cause.message.startsWith('invalid-') ? 'Проверьте количество мест и обновите состояние.' : worldError(cause); }
  finally { if (!disposed && current === previewGeneration) calculating.value = false; }
}
onScopeDispose(() => { disposed = true; generation++; previewGeneration++; });
</script>
<template lang="pug">
world-panel.equipment-expansion
  world-section-heading(title="Места оборудования" icon="toolbox")
    n-button(quaternary :loading="loading" :disabled="busy || Boolean(pending)" aria-label="Обновить места" title="Обновить места" @click="load")
      template(#icon)
        font-awesome-icon(icon="rotate" aria-hidden="true")
    world-help-hint(label="Расширение мест оборудования")
      p Станцию или сундук нужно разместить отдельно. Новые места сохраняют защиту помещения и не увеличивают его площадь.
  n-alert(closable v-if="error" type="error" role="alert") {{ error }}
  n-spin(v-if="loading" aria-label="Загрузка расширений")
  template(v-else-if="state")
    p(v-if="!state.supported") Условия покупки этого помещения не предусматривают дополнительные места.
    template(v-else-if="state.expansion")
      p Доступно {{ state.expansion.unlocked }} из {{ state.expansion.limit }} мест; {{ state.expansion.initial }} включено в покупку. Свободный бюджет комнаты: #[world-credits(live exact :identity="nodeId" :value="state.available")] .
      world-slot-grid.places(label="Места оборудования")
        .equipment-place(v-for="place in state.expansion.places" :key="place.position")
          font-awesome-icon(:icon="place.unlocked ? 'industry' : 'lock'" aria-hidden="true")
          strong Место {{ place.position }}
          span(v-if="place.unlocked") Доступно
          span(v-else) Закрыто · #[world-credits(:value="place.price")]
      router-link(:to="{ path: `/world/storage/${state.expansion.storageId}`, query: { node_id: nodeId } }") Открыть размещённые вещи
      p(v-if="state.expansion.unlocked === state.expansion.limit") Все предусмотренные места открыты.
      template(v-else)
        p(v-if="!state.writable") Покупки сейчас недоступны. Помещение должно действовать, а экономика и хранение мира — быть включены.
        label Количество следующих мест
          n-input-number(v-model:value="quantity" :min="1" :max="state.expansion.limit - state.expansion.unlocked" :precision="0" :disabled="locked")
        world-payment-sources(v-model:checked="topUp" :price="price" :available="state.available" :disabled="locked")
        p(v-if="quantity && quantity >= 3") В стоимость включена скидка 5%.
        n-button(:theme-overrides="worldActionButtonTheme" type="primary" :disabled="locked || calculating || !price" @click="preview") Открыть {{ quantity }}#[world-credits(:value="price ?? '0'" cost)]
</template>
<style scoped>
.equipment-expansion { display: grid; gap: .75rem; }
.equipment-place { display: grid; align-content: start; gap: .5rem; min-height: 7.5rem; padding: .65rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--bg-base); font-size: .8125rem; }.places svg { color: var(--primary); font-size: 1.3rem; }.places span { color: var(--text-muted); font-size: .75rem; }
label { display: grid; gap: .3rem; max-width: 28rem; }
</style>
