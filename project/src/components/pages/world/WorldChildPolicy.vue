<script setup lang="ts">
import { onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton } from 'naive-ui';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import { worldError } from '@/services/api/world';
import { previewChildPolicy } from '@/services/api/worldEconomy';
import WorldSectionHeading from './WorldSectionHeading.vue';

const props = defineProps<{ nodeId: number; settings: { rate: number; configured: boolean; world: boolean }; writable: boolean; command: WorldCommandRunner }>();
const emit = defineEmits<{ changed: [] }>();
const rate = ref(''), error = ref(''), loading = ref(false);
const accepted = shallowRef<Awaited<ReturnType<typeof previewChildPolicy>> | null>(null);
const { busy, pending } = props.command;
let generation = 0;
function changeRate(event: Event) { rate.value = (event.target as HTMLInputElement).value; }
function invalidate() { generation++; accepted.value = null; error.value = ''; loading.value = false; }
watch(() => [props.nodeId, props.settings, props.writable], () => { invalidate(); rate.value = String(props.settings.rate / 100); }, { immediate: true, flush: 'sync' });
watch(rate, invalidate, { flush: 'sync' });
onScopeDispose(invalidate);
async function preview(inherit: boolean) {
  if (!props.writable || loading.value || busy.value || pending.value) return;
  invalidate();
  const value = rate.value.trim().replace(',', '.');
  if (!inherit && (!/^\d{1,3}$/.test(value) || Number(value) > 100)) { error.value = 'Введите целое число от 0 до 100.'; return; }
  const current = generation;
  loading.value = true;
  try {
    const result = await previewChildPolicy(props.nodeId, inherit ? null : Math.round(Number(value) * 100));
    if (generation === current) accepted.value = result;
  } catch (cause) { if (generation === current) error.value = worldError(cause); }
  finally { if (generation === current) loading.value = false; }
}
async function save() {
  const result = accepted.value, current = generation;
  if (!result || !props.writable || busy.value || pending.value) return;
  if (await props.command.submit(`/nodes/${props.nodeId}/finance-policy`, result.input, result.quote) && current === generation) emit('changed');
}
</script>
<template lang="pug">
section.child-policy
  world-section-heading(:title="settings.world ? 'Ставка мира' : 'Отчисления дочерних объектов'" icon="cog" level="h3")
  small(:title="settings.world ? 'Ставка для объектов без правила родителя' : 'Текущая ставка для дочерних объектов'") {{ settings.rate / 100 }}% · {{ settings.world || !settings.configured ? 'Ставка мира' : 'Своя ставка' }}
  .policy-controls
    input.rate(type="number" step="1" min="0" max="100" inputmode="numeric" :value="rate" @input="changeRate" aria-label="Ставка в процентах" title="Ставка в целых процентах" :disabled="!writable || busy || !!pending")
    n-button(size="small" :disabled="!writable || busy || !!pending" :loading="loading" title="Изменить ставку" aria-label="Изменить ставку" @click="preview(false)")
      font-awesome-icon(icon="pencil-alt" aria-hidden="true")
    n-button(v-if="!settings.world && settings.configured" size="small" :disabled="!writable || busy || !!pending || loading" title="Вернуться к ставке мира" aria-label="Вернуться к ставке мира" @click="preview(true)")
      font-awesome-icon(icon="rotate" aria-hidden="true")
  n-alert(v-if="error" type="error") {{ error }}
  .policy-controls(v-if="accepted")
    span Новая ставка · {{ accepted.effective / 100 }}%
    n-button(size="small" type="primary" :disabled="!writable || busy || !!pending" title="Подтвердить ставку" aria-label="Подтвердить ставку" @click="save")
      font-awesome-icon(icon="check" aria-hidden="true")
</template>
<style scoped>
.child-policy { display: grid; gap: .75rem; justify-items: start; }
.child-policy p { margin: 0; }
.policy-controls { display: flex; align-items: center; gap: .35rem; }
.rate { box-sizing: border-box; width: 5rem; height: 2rem; padding: 0 .45rem; border: 1px solid var(--border); border-radius: .4rem; background: var(--bg-surface); color: var(--text); }
</style>
