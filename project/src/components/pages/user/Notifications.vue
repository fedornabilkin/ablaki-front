<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { NAlert, NButton } from 'naive-ui';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faCheckDouble } from '@fortawesome/free-solid-svg-icons';
import PageHeader from '@/components/PageHeader.vue';
import ListFilters from '@/components/ListFilters.vue';
import PagePager from '@/components/PagePager.vue';
import RequestState from '@/components/RequestState.vue';
import NotificationItem from '@/components/user/NotificationItem.vue';
import { useListQuery } from '@/hooks/useListQuery';
import { notificationSections } from '@/config/navigation';
import { notificationTypeOptions } from '@/entities/user/notificationCategory';
import { notificationPage } from '@/services/api/notificationCenter';
import { useNotificationInbox } from '@/store/notificationInbox';

const definitions = [
  { key: 'status', label: 'Статус', options: [{ value: 'unread', label: 'Непрочитанные' }, { value: 'read', label: 'Прочитанные' }] },
  { key: 'type', label: 'Категория', options: notificationTypeOptions },
];
const inbox = useNotificationInbox(), auth = useStore();
const { search, appliedSearch, filters, page, reset } = useListQuery({ status: '', type: '' });
const result = ref<Awaited<ReturnType<typeof notificationPage>> | null>(null);
const loading = ref(false), error = ref('');
const list = ref<HTMLElement | null>(null);
let request: AbortController | undefined;
async function load(resetList: boolean) {
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  if (resetList) { result.value = null; if (list.value) list.value.scrollTop = 0; }
  loading.value = true; error.value = '';
  if (!inbox.owner) { result.value = null; loading.value = false; return; }
  try {
    const data = await notificationPage(signal, page.value, appliedSearch.value, filters.value.status, filters.value.type);
    if (!signal.aborted) result.value = data;
  } catch {
    if (!signal.aborted) error.value = 'Не удалось загрузить список уведомлений.';
  } finally { if (!signal.aborted) loading.value = false; }
}
watch([() => inbox.owner, () => auth.state.auth.revision, page, appliedSearch, filters], () => load(true), { immediate: true });
watch(() => inbox.change, () => load(false));
onScopeDispose(() => request?.abort());
const emptyText = computed(() => appliedSearch.value || filters.value.status || filters.value.type ? 'По этим фильтрам уведомлений нет.' : 'Уведомлений пока нет.');
</script>
<template lang="pug">
page-header(page-title="Уведомления" :extra-links="notificationSections")
  template(#actions)
    n-button(v-if="inbox.count || inbox.readAllKey" quaternary circle title="Прочитать все" aria-label="Прочитать все" :disabled="inbox.writing" @click="inbox.mark()")
      font-awesome-icon(:icon="faCheckDouble" aria-hidden="true")
.container.page
  list-filters(v-model:search="search" v-model:values="filters" :filters="definitions" placeholder="Поиск по уведомлениям" @reset="reset")
  n-alert(v-if="inbox.actionError" type="warning" role="alert") {{ inbox.actionError }}
  request-state(:loading="loading && !result" :error="error" @retry="load(false)")
    section.inbox-list(v-if="result?.items.length" ref="list" tabindex="0" aria-label="Список уведомлений")
      notification-item(v-for="item in result.items" :key="item.id" :item="item")
    p.muted(v-else-if="result") {{ emptyText }}
  page-pager(v-if="result && !error" v-model:page="page" :result="result" :disabled="loading")
</template>
<style scoped>
.inbox-list { max-height: 60dvh; overflow-y: auto; overscroll-behavior-y: contain; scrollbar-gutter: stable; background: var(--bg-surface); border: 1px solid var(--border); border-radius: .5rem; }
.inbox-list > :first-child { border-top: 0; }
</style>
