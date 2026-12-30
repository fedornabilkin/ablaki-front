<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { loadWorkshopTools, toolRepairQuote } from '@/services/api/worldStorage';
import { worldError } from '@/services/api/world';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import WorldTravelNotice from './WorldTravelNotice.vue';

const props = defineProps<{nodeId:number; session:number; command:WorldCommandRunner; here:boolean; loading:boolean}>();
const tools = shallowRef<Awaited<ReturnType<typeof loadWorkshopTools>>>([]);
const offer = shallowRef<Awaited<ReturnType<typeof toolRepairQuote>>>();
const reading=ref(false), error=ref(''), message=ref('');
let generation=0;
const busy=computed(()=>reading.value || props.loading || props.command.busy.value);
const retry=computed(()=>props.command.pending.value?.path === '/storage/tool-repair'
  && props.command.pending.value.body.node_id === props.nodeId);
async function refresh(instance?:number) {
  const turn=++generation;
  reading.value=true;
  error.value='';
  offer.value=undefined;
  try {
    if (instance) {
      message.value='';
      const value=await toolRepairQuote(props.nodeId,instance);
      if (turn===generation) offer.value=value;
    } else {
      tools.value=[];
      const value=await loadWorkshopTools(props.nodeId);
      if(turn===generation) tools.value=value;
    }
  } catch (cause) {
    if(turn===generation) error.value=worldError(cause);
  } finally { if(turn===generation) reading.value=false; }
}
async function repair(replay=false) {
  if (busy.value) return;
  const shown=offer.value, turn=generation;
  if (replay ? !retry.value : (!shown || !!props.command.pending.value)) return;
  const result=replay ? await props.command.retry() : await props.command.submit('/storage/tool-repair',shown!.input,shown!.quote);
  if (turn!==generation) return;
  offer.value=undefined;
  message.value=result ? 'Ремонт завершён. Прочность восстановлена.' : '';
  if(result || !retry.value) await refresh();
}
watch(()=>[props.nodeId,props.session],()=>{message.value=''; void refresh();},{immediate:true});
onScopeDispose(()=>{generation++;});
</script>
<template lang="pug">
section.tools(aria-label="Ремонт инструмента")
  strong Ремонт инструмента
  world-travel-notice(v-if="!here" :node-id="nodeId" :session="session" message="Для ремонта подойдите к мастерской.")
  p(role="status" v-if="message || reading") {{ reading ? 'Проверяем рюкзак…' : message }}
  p(role="alert" v-if="error || command.error.value") {{ error || command.error.value }}
  button(v-if="retry" :disabled="busy" @click="repair(true)") Проверить предыдущий ремонт
  template(v-else-if="offer")
    strong {{ offer.name }} · {{ offer.current }} → {{ offer.maximum }}
    span {{ offer.station }} · из рюкзака
    span(v-for="m in offer.materials" :key="m.name") {{ m.name }} × {{ m.quantity }}
    span С личного баланса · {{ offer.price }} Cr
    button.confirm(:disabled="busy || !!command.pending.value" @click="repair()") Починить за {{ offer.price }} Cr
    button(:disabled="busy" @click="offer=undefined") Отмена
  template(v-else-if="!reading")
    p(v-if="!tools.length && !error") В рюкзаке нет повреждённых инструментов с рецептом ремонта.
    button(v-for="u in tools" :key="u.id" :disabled="busy || !!command.pending.value" @click="refresh(u.id)") {{ u.name }} · №{{ u.slot }} · {{ u.current }}/{{ u.maximum }}
    button(v-if="error || command.error.value" :disabled="busy" @click="refresh()") Обновить
</template>
<style scoped>
.tools { display:grid; grid-template-columns:minmax(0,1fr); gap:6px; padding:.6rem 0 }
button { border-radius:.5rem; border:1px solid #555; background:#242422; color:white; min-height:44px; cursor:pointer }
.confirm { background:#ff8a19; color:#171410; font-weight:bold }
button:disabled { opacity:.6 }
</style>
