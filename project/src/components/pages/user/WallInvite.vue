<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { NButton, NQrCode } from 'naive-ui';
import { visitWall } from '@/services/api/referrals';
import { errorText } from '@/services/api/portal';

const props = defineProps<{ login: string; path: string }>();
const store = useStore(), router = useRouter();
const guest = computed(() => !store.getters['auth/isAuthenticated']);
const href = computed(() => new URL(props.path, location.origin).href);
const sharing = ref(false);
const available = ref(false), busy = ref(false), message = ref('');
watch([() => props.login, guest], async ([login, anonymous], _, cleanup) => {
  let active = true;
  cleanup(() => { active = false; });
  available.value = false; sharing.value = false; message.value = '';
  if (anonymous) {
    try { const eligible = await visitWall(String(login)); if (active) available.value = eligible; }
    catch (cause) { if (active) message.value = errorText(cause); }
  }
}, { immediate: true });
async function join() {
  if (busy.value) return;
  busy.value = true;
  const login = props.login;
  try {
    if (await visitWall(login, true) && login === props.login && guest.value) await router.push('/users/registration');
    else if (login === props.login) message.value = 'Приглашение временно недоступно.';
  } catch (cause) { message.value = errorText(cause); }
  finally { busy.value = false; }
}
async function copy() {
  try { await navigator.clipboard.writeText(href.value); message.value = 'Ссылка скопирована.'; }
  catch { message.value = href.value; }
}
async function share() {
  try {
    if (navigator.share) await navigator.share({ url: href.value });
    else { await navigator.clipboard.writeText(href.value); message.value = 'Ссылка скопирована.'; }
  } catch (e) { if (!(e instanceof Error && e.name === 'AbortError')) message.value = href.value; }
}
</script>
<template>
  <div class="stack">
    <template v-if="guest && available">
      <p>После привязки своего Telegram, вступления в мир и трёх игровых действий новичку полагаются 50 Cr и до 5 рейтинга. Проверка занимает 48 часов.</p>
      <n-button @click="join" :loading="busy">Присоединиться по приглашению {{ login }}</n-button>
    </template>
    <n-button @click="sharing = !sharing" :aria-expanded="sharing">Поделиться стеной</n-button>
    <div v-if="sharing" class="stack">
      <n-qr-code :value="href" aria-label="QR-код ссылки на стену" />
      <div class="toolbar">
        <n-button @click="copy">Скопировать ссылку для Discord</n-button>
        <a :href="'https://t.me/share/url?url='+encodeURIComponent(href)" target="_blank" rel="noopener noreferrer">Telegram</a>
        <a :href="'mailto:?body='+encodeURIComponent(href)">Email</a>
        <n-button @click="share">Поделиться через приложение</n-button>
      </div>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
  </div>
</template>
