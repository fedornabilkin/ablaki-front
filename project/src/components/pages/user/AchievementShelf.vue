<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faAward, faChevronDown, faTrophy } from '@fortawesome/free-solid-svg-icons';
import PagePager from '@/components/PagePager.vue';
import { useAchievements } from '@/hooks/useAchievements';
import { useNotificationInbox } from '@/store/notificationInbox';
import type { BadgeWall } from '@/services/api/achievements';

const props = defineProps<{ wall?: BadgeWall }>();
const route = useRoute();
const { open, page, search, status, result, failed, loading, filter, load } = useAchievements(props.wall);
const filters = [['all', 'Все'], ['earned', 'Получены'], ['missing', 'Ещё не получены']] as const;
const format = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const heading = ref<HTMLButtonElement>();
if (!props.wall) {
  const inbox = useNotificationInbox();
  watch(() => inbox.change, () => { if (open.value) void load(true); });
  watch(() => route.query.achievements, value => {
    if (value !== 'earned') return;
    search.value = ''; filter('earned'); open.value = true;
    void nextTick(() => heading.value?.focus());
  }, { immediate: true });
}
</script>

<template lang="pug">
section.awards(:class="{ wall: !!wall }" aria-label="Достижения")
  button.toggle(ref="heading" type="button" :aria-expanded="open" @click="open = !open")
    font-awesome-icon(:icon="faTrophy" aria-hidden="true")
    span {{ wall ? 'Все достижения' : 'Достижения' }}
    font-awesome-icon.chevron(:icon="faChevronDown" aria-hidden="true")
  .catalogue(v-if="open" :aria-busy="loading")
    template(v-if="!wall")
      input(v-model="search" type="search" maxlength="120" placeholder="Поиск достижений" aria-label="Поиск достижений")
      .filters(role="group" aria-label="Статус достижения")
        button(v-for="[key, label] in filters" :key="key" type="button" :aria-pressed="status === key" @click="filter(key)") {{ label }}
    p(v-if="loading && !result" role="status") Загружаем достижения…
    p(v-else-if="failed" role="alert") Не удалось загрузить достижения.
      button.retry(type="button" @click="load()") Повторить
    template(v-else-if="result")
      p.muted(v-if="!result.total" role="status") {{ search.trim() ? 'Ничего не найдено' : wall || status === 'earned' ? 'Пока нет полученных достижений' : status === 'missing' ? 'Нет неполученных достижений' : 'Каталог пока пуст' }}
      ul(v-else)
        li(v-for="(item, i) of result.items" :key="item.code || i" :class="{ received: item.earnedAt !== null }")
          font-awesome-icon(:icon="faAward" aria-hidden="true")
          .copy
            strong {{ item.name }}
            time(v-if="item.earnedAt !== null" :datetime="new Date(item.earnedAt * 1000).toISOString()") Получено {{ format.format(item.earnedAt * 1000) }}
            small(v-else-if="item.code === 'first_construction'") Внесите вклад в стройку. Когда объект будет готов, вы получите отметку.
            small(v-else) Ещё не получено
      page-pager(v-if="result.total > result.pageSize" v-model:page="page" :result="result" :disabled="loading" local)
</template>

<style scoped>
.awards { min-width: 0; border-block-start: 1px solid var(--border); margin-top: .75rem; }
button, input { font: inherit; color: inherit; background: transparent; border: 0; min-height: 2.75rem; }
button { cursor: pointer; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.toggle { display: flex; align-items: center; gap: .65rem; width: 100%; padding: .25rem; font-weight: 600; }
.toggle svg:first-child, .received svg, .retry { color: var(--primary); }
.chevron { margin-left: auto; font-size: .75rem; }
[aria-expanded=true] .chevron { transform: rotate(180deg); }
input { width: 100%; border: 1px solid var(--border); border-radius: .6rem; padding: 0 .65rem; box-sizing: border-box; font-size: 1rem; }
.filters { display: flex; gap: .15rem; flex-wrap: wrap; margin-top: .35rem; }
.filters button { flex: auto; border-radius: .5rem; padding: 0 .25rem; font-size: .8125rem; }
[aria-pressed=true] { background: var(--primary); color: #141414; font-weight: 650; }
ul { padding: 0; margin: .35rem 0; }
li { display: flex; align-items: center; gap: .75rem; padding: .6rem .25rem; border-top: 1px solid var(--border); overflow-wrap: anywhere; }
li svg { flex: none; color: var(--text-muted); font-size: 1.25rem; }
.copy { min-width: 0; }
time, small { display: block; color: var(--text-muted); font-size: .8125rem; }
</style>
