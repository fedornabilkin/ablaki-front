<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { investmentAmount } from '@/entities/world/credits';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import EmploymentFields from './EmploymentFields.vue';
import WorldDisclosure from './WorldDisclosure.vue';
const props = defineProps<{ owner:number; session:number; nodeId:number; enabled:boolean; rate:string; writable:boolean }>();
const emit = defineEmits<{changed:[]}>();
const offer = useSimpleWorldCommand(computed(() => [props.owner,props.nodeId,'garden'].join('.')),computed(()=>props.session));
const allow=ref(props.enabled), value=ref(props.rate), saved=ref(false);
watch(()=>[props.enabled,props.rate],()=>{allow.value=props.enabled;value.value=props.rate;});
watch([allow,value],()=>{saved.value=false;});
const price=computed(()=>{try{return investmentAmount((allow.value?value.value:props.rate).trim().replace(',','.'));}catch{return null;}});
async function save(){
  if(!props.writable || offer.busy.value || !price.value)return;
  const result=offer.pending.value ? await offer.retry() : await offer.submit('objects/'+props.nodeId+'/mining/settings',{enabled:allow.value,reward_cr:price.value});
  if(result){saved.value=true;emit('changed');}
}
</script>
<template lang="pug">
world-disclosure(label="Работа в огороде" icon="users")
  employment-fields(v-model:enabled="allow" v-model:rate="value" unit="За урожай" :disabled="!writable || offer.busy.value || !!offer.pending.value")
    p Работник использует свои семена, воду и инструмент. Ставка резервируется из бюджета огорода при посеве. Оплата поступит после сбора в мини-склад огорода.
    p Отключение закроет новые заказы. Начатый посев можно завершить.
  p(v-if="!price" role="alert") Укажите положительную ставку.
  button(type="button" :disabled="!writable || !price || offer.busy.value" @click="save") {{ offer.pending.value ? 'Проверить сохранение' : 'Сохранить условия' }}
  p(v-if="offer.error.value" role="alert") {{ offer.error.value }}
  p(v-else-if="saved" role="status") Условия сохранены.
</template>
<style scoped>
button {width:100%;min-height:44px;border-radius:.6rem;background:var(--primary);color:#111;font-weight:700}
button:disabled {opacity:.55}
</style>
