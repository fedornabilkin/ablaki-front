<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import { NAlert, NButton, NCard, NForm, NFormItem, NInput } from 'naive-ui';
import AchievementShelf from './AchievementShelf.vue';
import PageHeader from '@/components/PageHeader.vue';
import { shortWall } from '@/services/api/referrals';
import WallInvite from './WallInvite.vue';
import RequestState from '@/components/RequestState.vue';
import { detail, field, date, person, mutate, errorText, type RecordData } from '@/services/api/portal';
import { usePageRequest } from '@/hooks/usePageRequest';
import { submitShortcut } from '@/services/submitShortcut';
const route = useRoute();
const store = useStore();
const login = computed(() => String(route.params.login));
const short = computed(() => route.path.startsWith('/u/'));
const { data, loading, error, refresh } = usePageRequest(() => short.value ? shortWall(login.value) : detail('users/wall/' + encodeURIComponent(login.value)), null as RecordData | null, [login, short, () => store.state.auth.revision]);
const own = computed(() => Boolean(data.value && store.getters['auth/user']?.username === data.value.username));
const description = ref('');
const editing = ref(false);
const saving = ref(false);
const saveError = ref('');
watch(login, () => { editing.value = false; saveError.value = ''; });
function edit() {
  description.value = typeof person(data.value).description === 'string' ? String(person(data.value).description) : '';
  editing.value = true;
}
async function save() {
  if (saving.value) return;
  saving.value = true; saveError.value = '';
  const current = login.value;
  const revision = store.state.auth.revision;
  try {
    await mutate('users/wall', 'patch', { description: description.value.trim() });
    if (current !== login.value || revision !== store.state.auth.revision) return;
    editing.value = false;
    await refresh();
    // Auth owns the account; never update it from a public wall response.
    await store.dispatch('auth/fetchData', { fresh: true });
  } catch (cause) { if (current === login.value) saveError.value = errorText(cause); }
  finally { saving.value = false; }
}
</script>
<template lang="pug">
page-header(:page-title="login")
.container.page.stack
  request-state(:loading="loading" :error="error" @retry="refresh")
    n-card(v-if="data" title="Об участнике")
      p.muted В сообществе с {{ date(data.created_at) }}
      p Рейтинг: {{ field(person(data).rating) }}
      wall-invite(:login="String(data.username)" :path="short ? '/u/' + encodeURIComponent(String(data.handle)) : '/wall/' + encodeURIComponent(login)")
      p(v-if="typeof data.qualified_count === 'number'") Активные приглашённые: {{ data.qualified_count }}
      p(v-if="Array.isArray(data.achievements) && data.achievements.length") Достижения: {{ data.achievements.join(', ') }}
      achievement-shelf(:key="JSON.stringify([login, short, store.state.auth.revision])" :wall="{ name: login, exact: !short }")
      .wall-statistics
        n-card(title="Статистика")
          .wall-stat
            strong {{ field(person(data).forum_credits_sent) }}
            span Передано кредитов на форуме
      .pre-wrap(v-if="!editing") {{ person(data).description || 'Участник пока ничего не рассказал о себе.' }}
      p.muted(v-if="own && person(data).description && !person(data).description_approved") Описание ожидает утверждения администратором и пока видно только вам.
      n-button.mt-3(v-if="own && !editing" @click="edit") Редактировать описание
      n-form.mt-3(v-if="own && editing" @submit.prevent="save")
        n-form-item(label="О себе" :label-props="{ for: 'description' }")
          n-input(:input-props="{ id: 'description' }" v-model:value="description" type="textarea" :autosize="{ minRows: 4, maxRows: 12 }" :disabled="saving" @keydown="submitShortcut($event, save)")
        .toolbar
          n-button(type="primary" attr-type="submit" :loading="saving") Сохранить
          n-button(:disabled="saving" @click="editing = false") Отмена
      n-alert.mt-3(v-if="saveError" type="error") {{ saveError }}
</template>

<style scoped>
.wall-statistics { margin-top: 1rem; }
.wall-stat { display: flex; flex-direction: column; gap: .25rem; }
</style>
