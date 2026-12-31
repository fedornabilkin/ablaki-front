<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue';
import { useStore } from 'vuex';
import { NButton } from 'naive-ui';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faArrowUpRightFromSquare, faCheck } from '@fortawesome/free-solid-svg-icons';
import { isAxiosError } from 'axios';
import { checkChannel, type Channel } from '@/services/api/telegramChannel';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { announceInventoryChange } from '@/services/inventorySignals';

const props = defineProps<{ campaign: Channel }>();
const emit = defineEmits<{ refresh: [] }>();
const store = useStore();
const session = computed(() => store.state.auth.revision);
const scope = computed(() => `${store.state.auth.user?.id}.channel-gift.${props.campaign.version}.${props.campaign.revision}`);
const { submit, retry, busy, pending, error } = useSimpleWorldCommand(scope, session);
const path = 'economy/goals/claim';
const checking = ref(false), message = ref(''), proof = ref(''), delivered = ref(false);
const controller = new AbortController();
let expiry: ReturnType<typeof setTimeout>;
onScopeDispose(() => { controller.abort(); clearTimeout(expiry); });

async function verify() {
  if (checking.value || busy.value || pending.value) return;
  checking.value = true; message.value = ''; error.value = '';
  const current = session.value;
  try {
    const checked = await checkChannel(props.campaign, controller.signal);
    if (controller.signal.aborted || current !== session.value) return;
    proof.value = checked.proof;
    clearTimeout(expiry);
    expiry = setTimeout(() => {
      proof.value = '';
      if (!busy.value && !pending.value && !delivered.value) message.value = 'Подтверждение устарело. Проверьте подписку ещё раз.';
    }, checked.ttl * 1000);
  } catch (e) {
    if (controller.signal.aborted || current !== session.value) return;
    const response = isAxiosError(e) ? e.response : null;
    message.value = typeof response?.data?.message === 'string' ? response.data.message : 'Не удалось проверить подписку. Попробуйте позже.';
    if (response?.status === 409) emit('refresh');
  } finally { checking.value = false; }
}

async function claim() {
  if (checking.value || busy.value || delivered.value || (!proof.value && !pending.value)) return;
  const {version, revision} = props.campaign;
  const current = session.value;
  const saved = pending.value;
  if (saved && (saved.path !== path || saved.body.code !== 'telegram-channel' || saved.body.version !== version
    || saved.body.revision !== revision)) { message.value = 'Обновите профиль для сверки выдачи.'; return; }
  message.value = '';
  const result = await (saved ? retry() : submit(path, {code:'telegram-channel',version,revision,proof:proof.value}));
  if (controller.signal.aborted || current !== session.value) return;
  clearTimeout(expiry); proof.value = '';
  if (result) {
    delivered.value = true;
    announceInventoryChange();
  } else if (pending.value) {
    message.value = 'Результат пока неизвестен. Нажмите «Проверить выдачу». Второй подарок не начислится.';
  } else emit('refresh');
}
</script>

<template lang="pug">
section.channel-gift(aria-label="Подарок за подписку")
  strong Подарок за подписку
  p {{ campaign.items.map(item => item.name + ' × ' + item.quantity).join(' · ') }}
  p.received(v-if="campaign.claimed || delivered" role="status")
    font-awesome-icon(:icon="faCheck" aria-hidden="true")
    |  Подарок получен
  template(v-else)
    a(:href="campaign.url" target="_blank" rel="noopener noreferrer") Открыть канал
      font-awesome-icon(:icon="faArrowUpRightFromSquare" aria-hidden="true")
    p(v-if="!campaign.linked") Сначала подключите Telegram.
    p(v-else-if="campaign.blocked") Этот Telegram уже получил подарок.
    template(v-else)
      n-button(v-if="pending || proof" type="primary" :loading="busy" :disabled="busy" @click="claim") {{ pending && !busy ? 'Проверить выдачу' : 'Забрать в рюкзак' }}
      n-button(v-else :loading="checking" :disabled="checking" @click="verify") Проверить подписку
      p(v-if="message || error" role="status") {{ message || error }}
      p(v-else-if="proof && !busy" role="status") Подписка подтверждена
</template>

<style scoped>
.channel-gift { display:grid; justify-items:start; gap:.45rem; margin-top:.75rem; min-width:0; padding:.75rem; background:var(--bg-surface); border:1px solid var(--border); border-radius:.75rem; }
.channel-gift p { margin:0; font-size:.9rem; overflow-wrap:anywhere; }
.channel-gift a { display:inline-flex; align-items:center; gap:.5rem; min-height:40px; }
.channel-gift :deep(button) { min-height:42px; max-width:100%; }
.received { color:var(--primary); }
</style>
