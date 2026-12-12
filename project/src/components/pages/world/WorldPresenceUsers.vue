<script setup lang="ts">
import AppDialog from '@/components/AppDialog.vue';
import ListFilters from '@/components/ListFilters.vue';
import PagePager from '@/components/PagePager.vue';
import RequestState from '@/components/RequestState.vue';
import UserAvatar from '@/components/user/UserAvatar.vue';
import { useListQuery } from '@/hooks/useListQuery';
import { usePageRequest } from '@/hooks/usePageRequest';
import { loadPresenceUsers } from '@/services/api/worldPresence';

const props = defineProps<{ nodeId: number; label: string }>();
const emit = defineEmits<{ close: [] }>();
const prefix = 'occupants' + props.nodeId;
const { page, search, appliedSearch, reset } = useListQuery({}, { prefix });
const { data, loading, error, refresh } = usePageRequest(
  () => loadPresenceUsers(props.nodeId, page.value, appliedSearch.value),
  null, [page, appliedSearch]
);
</script>
<template lang="pug">
app-dialog(icon="users" :show="true" :auto-focus="false" :title="'Персонажи · ' + label" :style="{ width: 'min(28rem, calc(100vw - 1.5rem))' }" @update:show="emit('close')")
  p.muted Здесь и во вложенных объектах
  list-filters(v-if="search || appliedSearch || (data && data.pageCount > 1)" v-model:search="search" :loading="loading" placeholder="Найти пользователя" @reset="reset")
  request-state(:loading="loading" :error="error" @retry="refresh")
    template(v-if="data")
      p.muted(v-if="!data.items.length" role="status") {{ appliedSearch ? 'Никого не нашли.' : 'Здесь пока никого нет.' }}
      ul.occupants(v-else aria-label="Список пользователей")
        li(v-for="user in data.items" :key="user.id")
          user-avatar(:user="user" :size="36" :show-rating="false")
      page-pager(v-if="data.pageCount > 1" v-model:page="page" :query-prefix="prefix" :result="data")
</template>
<style scoped>
.occupants { list-style: none; padding: 0; margin: 0 0 .75rem; max-height: 48dvh; overflow-y: auto; overscroll-behavior: contain; }
.occupants li { padding: .5rem .25rem; }
.occupants li + li { border-top: 1px solid var(--border); }
</style>
