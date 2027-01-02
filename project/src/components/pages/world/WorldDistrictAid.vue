<script setup lang="ts">
import { NButton } from 'naive-ui';
import { computed, ref, watch } from 'vue';
import { formatExactCredits as cr } from '@/entities/world/credits';
import type { parseAid } from '@/services/api/worldAid';
import WorldHelpHint from './WorldHelpHint.vue';
const day = (t: number) => new Date(t * 1000).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
const props = defineProps<{ aid: ReturnType<typeof parseAid>; disabled: boolean }>();
const emit = defineEmits<{ act: [action: 'aid_join' | 'aid_leave', token: string] }>();
const confirm = ref(false);
watch(() => props.aid.token, () => { confirm.value = false; });
const action = computed(() => props.aid.enabled ? 'Выйти' : 'Участвовать');
function choose() {
  if (props.disabled) return;
  if (confirm.value) {
    emit('act', props.aid.enabled ? 'aid_leave' : 'aid_join', props.aid.token);
    confirm.value = false;
  } else confirm.value = true;
}
</script>
<template lang="pug">
section.district-aid(aria-label="Взаимопомощь района")
  header
    strong Взаимопомощь района
    world-help-hint(label="Как работает взаимопомощь")
      p Участие добровольное. Взнос 0,25% с новых заработков и продаж при открытом рынке. Общая касса ограничена 2 Cr на жителя.
      p После первого взноса касса может доплатить за порцию или ночь, если денег не хватает. Деньги получает столовая или ночлег. За 365 игровых суток с первой помощи доступно до 48 порций и 120 ночей. Для продления нужен новый взнос.
      p Вывод средств и непроверенные расходы ограничивают помощь. При выходе взносы прекращаются без возврата.
  span В кассе {{ cr(aid.balance) }} из {{ cr(aid.cap) }} Cr
  small(v-if="!aid.market") Рынок закрыт, взносы приостановлены.
  template(v-if="aid.enabled")
    small(v-if="aid.standing === 'contribution'") Для помощи нужен новый взнос.
    small(v-else-if="aid.standing === 'withdrawal'") Доплата недоступна из-за недавнего списания вне питания и ночлега.
    small(v-else) Осталось {{ aid.meal }} порц. и {{ aid.night }} ноч.
    small(v-if="aid.end") Расчётная дата обновления · {{ day(aid.end) }}
    small(v-if="aid.latest") {{ aid.latest.kind === 'fee' ? 'Последний взнос' : aid.latest.kind === 'meal' ? 'Помощь с питанием' : 'Помощь с ночлегом' }} · {{ cr(aid.latest.amount) }} Cr
  details(v-if="aid.audit")
    summary Сводка района
    small Жителей {{ aid.audit.residents }} · взносы {{ cr(aid.audit.fees) }} Cr · выплаты {{ cr(aid.audit.services) }} Cr · порции {{ aid.audit.portions }} · ночи {{ aid.audit.stays }}
    small(v-if="aid.audit.since") Первый взнос · {{ day(aid.audit.since) }}
  p(v-if="confirm" role="status") {{ aid.enabled ? 'Взносы и помощь прекратятся. Сохранённые взносы останутся в кассе.' : 'Удерживать 0,25% с будущей зарплаты и продаж? После первого взноса помощь при нехватке средств будет автоматической. Списания вне питания и ночлега могут ограничить помощь на 365 игровых суток.' }}
  footer
    n-button(size="small" :disabled="disabled || (!aid.enabled && !aid.market)" @click="choose") {{ confirm ? 'Подтвердить' : action }}
    n-button(v-if="confirm" size="small" @click="confirm = false") Отмена
</template>
<style scoped>
.district-aid { display: grid; gap: .4rem; min-width: 0; overflow-wrap: anywhere; }
header, footer { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
summary { cursor: pointer; }
p { margin: 0; }
</style>
