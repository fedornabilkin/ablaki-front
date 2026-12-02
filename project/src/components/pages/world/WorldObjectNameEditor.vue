<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { NButton, NInput, type InputInst } from 'naive-ui';
import type { WorldNode } from '@/entities/world/types';
import { editableWorldName, normalizeWorldName, worldNameError } from '@/entities/world/names';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';

const props = defineProps<{ node: WorldNode; owner: number; session: number }>();
const emit = defineEmits<{ saved: []; refresh: [] }>();
const runner = useSimpleWorldCommand(computed(() => props.owner + '.' + props.node.id + '.rename'), computed(() => props.session));
const { error, busy, pending } = runner;
const editing = ref(false), draft = ref(''), expected = ref(''), input = ref<InputInst>();
const invalid = computed(() => worldNameError(draft.value));
watch(() => props.node.name, name => {
  if (editing.value && error.value && !pending.value) expected.value = name;
});
async function open() {
  error.value = '';
  expected.value = props.node.name;
  draft.value = editableWorldName(expected.value, props.node.id);
  editing.value = true;
  await nextTick(); input.value?.focus(); input.value?.select();
}
function cancel() { if (!busy.value && !pending.value) editing.value = false; }
async function save() {
  if (busy.value || (!pending.value && invalid.value)) return;
  const result = pending.value ? await runner.retry() : await runner.submit('objects/' + props.node.id + '/rename', {
    name: normalizeWorldName(draft.value), expected_name: expected.value,
  });
  if (result) { editing.value = false; emit('saved'); }
  else if (!pending.value) {
    expected.value = props.node.name;
    emit('refresh');
  }
}
</script>
<template lang="pug">
n-button(v-if="!editing && !pending" size="small" text title="Переименовать объект" aria-label="Переименовать объект" @click="open")
  font-awesome-icon(icon="pencil-alt" aria-hidden="true")
form.object-name(v-else aria-label="Переименование объекта" @submit.prevent="save" @keydown.esc.prevent="cancel")
  .object-name__controls
    n-input(ref="input" v-model:value="draft" size="small" :placeholder="node.name" :disabled="busy || !!pending" :status="invalid ? 'error' : undefined" :input-props="{ 'aria-label': 'Новое название объекта' }")
    n-button(size="small" attr-type="submit" :loading="busy" :disabled="busy || (!pending && !!invalid)" :title="pending ? 'Повторить сохранение' : 'Сохранить название'" :aria-label="pending ? 'Повторить сохранение' : 'Сохранить название'")
      font-awesome-icon(:icon="pending ? 'rotate' : 'check'" aria-hidden="true")
    n-button(size="small" title="Отмена" aria-label="Отменить переименование" :disabled="busy || !!pending" @click="cancel")
      font-awesome-icon(icon="times" aria-hidden="true")
  small(v-if="invalid || error" role="alert") {{ invalid || error }}
  small(v-else) Пустое поле — название по шаблону с номером объекта.
</template>
<style scoped>
.object-name { display: grid; gap: .25rem; min-width: 0; }
.object-name__controls { display: flex; gap: .3rem; align-items: center; }
.object-name__controls .n-input { width: min(14rem, 45vw); }
small { color: var(--text-muted); }
small[role=alert] { color: var(--error-color, #e88080); }
</style>
