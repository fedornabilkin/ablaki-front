<script setup lang="ts">
import WorldHelpHint from './WorldHelpHint.vue';
import AppDialog from '@/components/AppDialog.vue';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { NButton, NProgress, NAlert } from 'naive-ui';
import { worldActionButtonTheme } from '@/entities/world/theme';
import CraftGatherButton from '../craft/CraftGatherButton.vue';
import { gatherState } from '@/services/api/simpleWorld';
import { useGatherCountdown, type GatherItem, type GatherState } from '@/hooks/useGatherCountdown';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { worldError } from '@/services/api/world';
const props = defineProps<{ nodeId: number; owner: number; session: number; revision: number; writable: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const state = ref<GatherState | null>(null), error = ref(''), open = ref(false);
const receipt = ref<GatherItem[] | null>(null);
const shownItems = computed(() => receipt.value ?? state.value?.gather_items ?? []);
const progress = computed(() => state.value?.gather_limit ? Math.round(100 * (state.value.gather_remaining ?? 0) / state.value.gather_limit) : 0);
const runner = useSimpleWorldCommand(computed(() => `${props.owner}.${props.nodeId}.hero-gather`), computed(() => props.session));
const claimLabel = computed(() => runner.pending.value ? 'Повторить запрос' : 'Собрать в рюкзак');
let generation = 0, disposed = false;
async function load() {
  const current = ++generation;
  try {
    const next = await gatherState(props.nodeId);
    if (!disposed && current === generation) { state.value = next; error.value = ''; }
  } catch (cause) { if (!disposed && current === generation) error.value = worldError(cause); }
}
const countdown = useGatherCountdown(state, load);
async function gather() {
  error.value = ''; const current = props.session, id = props.nodeId;
  const result = runner.pending.value ? await runner.retry() : await runner.submit(`objects/${id}/gather`);
  if (!result || disposed || current !== props.session || id !== props.nodeId) return;
  receipt.value = Array.isArray(result.gathered_items) ? result.gathered_items.map(item => {
    const row = item as GatherItem;
    return { ...row, icon: row.icon ?? state.value?.gather_items?.find(resource => resource.name === row.name)?.icon };
  }) : [];
  if (typeof result.gather_available === 'boolean') state.value = { gather_available: result.gather_available, gather_available_at: Number(result.gather_available_at), server_time: Number(result.server_time),
    ...(typeof result.gather_remaining === 'number' ? {gather_remaining: result.gather_remaining} : {}),
    ...(typeof result.gather_limit === 'number' ? {gather_limit: result.gather_limit} : {}),
    ...(typeof result.gather_exhausted === 'boolean' ? {gather_exhausted: result.gather_exhausted} : {}),
    ...(typeof result.gather_minimum === 'boolean' ? {gather_minimum: result.gather_minimum} : {}) };
  emit('changed'); void load();
}
watch([() => props.nodeId, () => props.session], () => { state.value = null; error.value = ''; open.value = false; receipt.value = null; }, { flush: 'sync' });
watch([() => props.nodeId, () => props.session, () => props.revision], load, { immediate: true });
onScopeDispose(() => { disposed = true; generation++; });
</script>
<template lang="pug">
.world-hero-gather
  craft-gather-button.world-action(:available="state?.gather_available ?? true" :remaining="state?.gather_remaining" :limit="state?.gather_limit" :exhausted="state?.gather_exhausted" :minimum="state?.gather_minimum" :disabled="!state || !writable || runner.busy.value" :countdown="countdown" @gather="receipt = null; open = true")
  template(v-if="!open")
    p.gather-feedback(v-if="error || runner.error.value" role="alert") {{ runner.error.value || error }}
    n-button(v-if="runner.pending.value" size="small" :disabled="runner.busy.value" @click="gather") Повторить сбор
    n-button(v-else-if="error" size="small" @click="load") Обновить данные сбора
  app-dialog(icon="cubes" v-model:show="open" title="Ежедневный сбор сырья" :style="{ width: 'min(32rem, 94vw)' }")
    n-alert.gather-receipt(v-if="receipt" type="success" closable @close="receipt = null") Сырьё собрано в рюкзак.
    .gather-summary
      span(v-if="state?.gather_minimum") Ежедневный минимум
      span(v-else) Осталось стартовых сборов: {{ state?.gather_remaining ?? 0 }} / {{ state?.gather_limit ?? 0 }}
      world-help-hint(label="Как устроен сбор сырья")
        p Стартовый запас постепенно уменьшается. Построенная добыча сокращает соответствующую выдачу вдвое. После исчерпания запаса остаётся по одной единице каждого ресурса, включая песок и глину, раз в сутки.
        p(v-if="state?.gather_items?.some(item => item.name.trim() === 'Морковь')") Каждый день — ещё одна морковь. Из неё можно изготовить две семечки без станка и снова посадить грядку.
    n-progress(v-if="!state?.gather_minimum" type="line" :percentage="progress" :show-indicator="false")
    ul.gather-items(:aria-label="receipt ? 'Полученные ресурсы' : 'Ресурсы для сбора'")
      li(v-for="item in shownItems" :key="item.name" tabindex="0" :aria-label="item.name + ' ×' + item.quantity")
        font-awesome-icon(:icon="item.icon || 'cube'" aria-hidden="true")
        strong ×{{ item.quantity }}
        span.resource-name(aria-hidden="true") {{ item.name }}
    n-alert(v-if="runner.error.value || error || state?.gather_reason" type="warning" role="alert") {{ runner.error.value || error || state?.gather_reason }}
    n-button(:theme-overrides="worldActionButtonTheme" type="primary" :title="claimLabel" :aria-label="claimLabel" :loading="runner.busy.value" :disabled="!writable || runner.busy.value || (!runner.pending.value && (!state?.gather_available || state?.gather_can_claim === false))" @click="gather")
      template(#icon)
        font-awesome-icon(:icon="runner.pending.value ? 'rotate' : 'bag-shopping'" aria-hidden="true")
</template>
<style scoped>
.gather-receipt { margin-bottom: 1rem; }
.gather-summary { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.gather-items { padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: .4rem; }
.gather-items li { position: relative; display: inline-flex; align-items: center; gap: .4rem; padding: .25rem .55rem; background: var(--bg-surface); border: 1px solid var(--border); border-radius: 1rem; cursor: help; }
.resource-name { display: none; position: absolute; z-index: 1; bottom: calc(100% + .2rem); left: 0; width: max-content; max-width: 12rem; padding: .2rem .5rem; background: var(--bg-surface); border: 1px solid var(--border); border-radius: .35rem; }
.gather-items li:hover .resource-name, .gather-items li:focus .resource-name { display: block; }
.world-hero-gather { display: flex; flex-wrap: wrap; align-items: flex-start; gap: .4rem; min-width: 0; }
.gather-feedback { flex-basis: 100%; margin: 0; overflow-wrap: anywhere; color: var(--text-primary); }
</style>
