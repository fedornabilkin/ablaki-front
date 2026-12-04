<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { NAlert, NButton, NCard, NInput, NPagination } from 'naive-ui';
import PageHeader from '@/components/PageHeader.vue';
import RequestState from '@/components/RequestState.vue';
import { usePageRequest } from '@/hooks/usePageRequest';
import { errorText } from '@/services/api/portal';
import { dashboard, referralCommand, type ReferralView, type ReferralDashboard } from '@/services/api/referrals';

const store = useStore();
const session = computed(() => store.state.auth.revision);
const view = ref<ReferralView>('people'), page = ref(1), search = ref(''), level = ref(0);
const searchInput = ref(''), handle = ref('');
const address = ref(''), code = ref(''), feedback = ref(''), busy = ref(false);
const tabs = { people: 'Приглашённые', rewards: 'Начисления', prizes: 'Конкурсные ящики' } as const;
const names: Record<string,string> = { registered:'Зарегистрирован', legacy:'До запуска программы', qualified:'Условия выполнены',
  hold:'На проверке', email_pending:'Ожидает подтверждения почты', verified:'Почта подтверждена', character_created:'Персонаж создан',
  pending:'Ожидает проверки', released:'Начислено', rejected:'Отклонено', revoked:'Отозвано',
  direct:'Пригласивший', newcomer:'Новичок', second:'Второй уровень', week:'Активность через неделю', level3:'Третий уровень профессии' };
const items: Record<string,string> = { 'classic-log':'Бревно','classic-water':'Вода','world-travel-ration':'Дорожный паёк','classic-bed':'Кровать' };
const date = (value: number | undefined) => value ? new Date(Number(value)*1000).toLocaleString('ru-RU') : '';
watch([search, view, level], () => { page.value = 1; }, {flush:'sync'});
watch(session, () => { page.value = 1; address.value = ''; code.value = ''; feedback.value = ''; });
const { data, loading, error, refresh } = usePageRequest(() => dashboard(view.value,page.value,search.value,level.value),
  null as ReferralDashboard | null,[session,view,page,search,level]);
async function submit(action: Parameters<typeof referralCommand>[0], input: object, success: string) {
  if (busy.value) return;
  busy.value = true; feedback.value = '';
  const revision = session.value;
  try {
    await referralCommand(action,input);
    if (revision !== session.value) return;
    feedback.value = success;
    if (action === 'verify') code.value = '';
    await refresh();
  } catch (e) { if (revision===session.value) feedback.value = errorText(e); }
  finally { busy.value = false; }
}
</script>
<template>
  <page-header page-title="Мои рефералы" />
  <div class="container page stack">
    <request-state :loading="loading" :error="error" @retry="refresh">
      <template v-if="data">
        <n-card title="Приглашения">
          <p v-if="data.inviter">Вас пригласил <router-link :to="'/wall/'+encodeURIComponent(data.inviter)">{{ data.inviter }}</router-link>.</p>
          <p v-if="data.can_invite">Ваша ссылка для друзей — <router-link :to="data.wall_path">{{ data.wall_path }}</router-link>.</p>
          <p v-else>Для приглашений подтвердите почту, вступите в мир и выполните игровое действие. Аккаунту должно быть не менее трёх дней.</p>
          <details><summary>Изменить адрес стены</summary>
            <form class="toolbar" @submit.prevent="submit('handle',{name:handle},'Адрес стены сохранён.')">
              <n-input v-model:value="handle" placeholder="Имя для /u/ · от 3 до 24 символов" />
              <n-button attr-type="submit" :disabled="busy || !handle">Сохранить</n-button>
            </form>
          </details>
          <n-button :disabled="busy" @click="submit('preference',{enabled:!data.enabled},'Настройка сохранена.')">{{ data.enabled ? 'Отключить приглашения' : 'Включить приглашения' }}</n-button>
          <div v-if="!data.verified" class="stack">
            <n-input v-if="!data.has_email" v-model:value="address" placeholder="Email для подтверждения" />
            <n-button :disabled="busy" @click="submit('email',{email:address},'Код отправлен на почту и действует 15 минут.')">Отправить код на почту</n-button>
            <form class="toolbar" @submit.prevent="submit('verify',{code},'Почта подтверждена.')">
              <n-input v-model:value="code" placeholder="Код из письма" />
              <n-button attr-type="submit" :disabled="busy || !code.trim()">Подтвердить</n-button>
            </form>
          </div>
          <p>Ожидается {{ data.totals.pending }} Cr · Начислено {{ data.totals.released }} Cr · Отозвано {{ data.totals.revoked }} Cr</p>
        </n-card>
        <div class="toolbar" aria-label="Разделы реферальной программы">
          <n-button v-for="(label, key) in tabs" :key="key" :type="view===key?'primary':'default'" @click="view=key">{{ label }}</n-button>
        </div>
        <n-card :title="tabs[view]">
          <template v-if="view !== 'prizes'">
            <form class="toolbar" @submit.prevent="search=searchInput.trim()">
              <n-input v-model:value="searchInput" clearable placeholder="Найти по имени" /><n-button attr-type="submit">Найти</n-button>
            </form>
            <label v-if="view==='people'">Уровень приглашения
              <select v-model.number="level"><option :value="0">Оба уровня</option><option :value="1">Первый</option><option :value="2">Второй</option></select>
            </label>
          </template>
          <p v-else>За призовое место в недельном конкурсе можно получить ящик ресурсов, предметов или переносной объект. Откройте его, когда в рюкзаке есть место.</p>
          <p v-if="!data.items.length">Записей пока нет.</p>
          <ul v-else>
            <li v-for="row in data.items" :key="row.id || row.user_id">
              <template v-if="view==='people'"><router-link :to="'/wall/'+encodeURIComponent(row.username || '')">{{ row.username }}</router-link> · Уровень {{ row.level }} · {{ names[row.status!] }}</template>
              <template v-else-if="view==='rewards'">{{ row.username }} · {{ names[row.event!] }} · {{ names[row.role!] }} · {{ names[row.status!] }} · {{ row.credits }} Cr · {{ row.status==='pending'?row.rating:row.paid_rating }} рейтинга <span v-if="row.status==='pending'">· Проверка до {{ date(row.due_at) }}</span></template>
              <template v-else>
                Неделя с {{ row.week }} · Место {{ row.place }} · Приглашений {{ row.score }} · Присуждён {{ date(row.awarded_at) }}
                <template v-if="row.claimed_at"> · Получен {{ date(row.claimed_at) }} · <span v-for="(quantity, item) in row.items" :key="item">{{ items[item] || item }} × {{ quantity }} </span></template>
                <n-button v-else :disabled="busy" @click="submit('claim',{prize_id:Number(row.id)},'Ящик открыт. Содержимое добавлено в рюкзак.')">Открыть ящик</n-button>
              </template>
            </li>
          </ul>
          <n-pagination v-if="data.pages>1" v-model:page="page" :page-count="data.pages" />
        </n-card>
      </template>
    </request-state>
    <n-alert v-if="feedback" aria-live="polite">{{ feedback }}</n-alert>
  </div>
</template>
