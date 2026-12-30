<script setup lang="ts">
import { computed, watch, ref, shallowRef, toRef, onScopeDispose } from 'vue';
import AtlasObjectDialog from '../world/AtlasObjectDialog.vue';
import { discardPlace } from '@/services/api/worldGround';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { worldError } from '@/services/api/world';
import { useToasts } from '@/hooks/useToasts';
import type { CraftSlot } from '@/services/api/classicCraft';

const props = defineProps<{ owner: number; session: number; slot?: CraftSlot; name?: string; blocked: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const runner = useSimpleWorldCommand(computed(() => props.owner + '.discard'), toRef(props,'session'));
const { pending, busy } = runner;
// A lost reply can leave the original slot empty after reload. Keep its receipt reachable.
defineExpose({ recovering: computed(() => !!pending.value) });
const open = ref(!!pending.value), loading = ref(false), message = ref(''), count = ref('1');
const place = shallowRef<Awaited<ReturnType<typeof discardPlace>>>();
const stack = computed(() => place.value?.items.find(i => i.id === props.slot?.id && i.itemId === props.slot?.item_id));
const amount = computed(() => /^[1-9]\d*$/.test(count.value) && Number(count.value) <= (stack.value?.quantity ?? 0) ? Number(count.value) : 0);
const toast = useToasts();
let controller: AbortController | undefined;
function close() {
  controller?.abort();
  open.value = false;
  place.value = undefined;
}
onScopeDispose(close);
watch([() => props.slot?.id, () => props.slot?.item_id], () => {
  if (!busy.value && !pending.value) close();
});
async function preview() {
  if (busy.value || pending.value) return;
  open.value = loading.value = true;
  count.value = '1'; message.value = ''; place.value = undefined;
  controller?.abort();
  const request = controller = new AbortController();
  try {
    const result = await discardPlace(request.signal);
    if (request.signal.aborted) return;
    place.value = result;
    if (!stack.value) message.value = 'Стопка изменилась или предмет занят. Обновите рюкзак.';
  } catch (e) { if (!request.signal.aborted) message.value = worldError(e); }
  finally { if (controller === request) loading.value = false; }
}
async function confirm(retry = false) {
  if (busy.value || props.blocked) return;
  if (retry && !/^nodes\/[1-9]\d*\/ground-drop$/.test(pending.value?.path ?? '')) return;
  const row = stack.value, at = place.value;
  if (!retry && (!at || !amount.value || !row || pending.value)) return;
  const result = retry ? await runner.retry() : await runner.submit('nodes/' + at!.node + '/ground-drop', {
    inventory_id: row!.id, revision: row!.revision, quantity: amount.value, location: at!.location,
  });
  if (result) {
    toast.success('Предметы оставлены на земле.');
    close(); emit('changed');
  } else {
    place.value = undefined;
    message.value = runner.error.value || 'Проверьте результат операции.';
  }
}
</script>
<template lang="pug">
button.discard(v-if="slot || pending" type="button" :disabled="blocked || busy" @click="pending ? open = true : preview()") {{ pending ? 'Проверить выброс' : 'Выбросить' }}
atlas-object-dialog(v-if="open" title="Оставить на земле" icon="box" :locked="busy" @close="close")
  .drop
    p(v-if="loading" role="status") Уточняем местоположение…
    template(v-else-if="pending")
      p(role="alert") Ответ не получен. Проверить исходную операцию с тем же количеством и местом?
      button(:disabled="busy || blocked" @click="confirm(true)") Проверить и завершить
    template(v-else-if="stack && place")
      strong {{ stack.name }} · {{ place.name }}
      label Количество из {{ stack.quantity }}
        input(v-model="count" inputmode="numeric" :disabled="busy" maxlength="9")
      p Другие персонажи могут подобрать предметы.
      button(:disabled="!amount || busy || blocked" @click="confirm()") {{ busy ? 'Оставляем…' : 'Подтвердить выброс' }}
    template(v-else)
      p(role="alert") {{ message }}
      button(@click="preview") Уточнить место и количество
    button(:disabled="busy" @click="close") Отмена
</template>
<style scoped>
.drop { display:grid; gap:.7rem; }
.drop p { margin:0; }
.drop input { max-width:7ch; margin-inline-start:.75rem; text-align:center; }
.discard,.drop button,.drop input { color:inherit; background:var(--background-secondary,#242424); min-height:44px; border:1px solid #7777; border-radius:.6rem; padding:0 .75rem; }
.drop button:first-of-type { background:var(--primary); color:#111; font-weight:bold; }
button:disabled { opacity:.5; }
</style>
