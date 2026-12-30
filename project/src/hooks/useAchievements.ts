import { onScopeDispose, ref, shallowRef, watch } from 'vue';
import { achievements, type AchievementPage, type BadgeStatus, type BadgeWall } from '@/services/api/achievements';

export function useAchievements(wall?: BadgeWall) {
  const open = ref(false), search = ref(''), applied = ref(''), page = ref(1);
  const status = ref<BadgeStatus>('all'), result = shallowRef<AchievementPage>();
  const loading = ref(false), failed = ref(false);
  let request: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(search, value => {
    clearTimeout(timer);
    timer = setTimeout(() => { applied.value = value.trim(); page.value = 1; }, 250);
  });
  function filter(value: BadgeStatus) {
    status.value = value;
    page.value = 1;
  }
  async function load(quiet = false) {
    request?.abort();
    failed.value = false;
    if (!quiet) result.value = undefined;
    loading.value = open.value;
    if (!open.value) return;
    request = new AbortController();
    const { signal } = request;
    try {
      const data = await achievements(page.value, status.value, applied.value, signal, wall);
      if (signal.aborted) return;
      const last = Math.max(1, Math.ceil(data.total / data.pageSize));
      if (page.value > last) page.value = last;
      else result.value = data;
    } catch {
      if (!signal.aborted) { result.value = undefined; failed.value = true; }
    } finally { if (!signal.aborted) loading.value = false; }
  }
  watch([open, page, applied, status], () => { void load(); });
  onScopeDispose(() => { clearTimeout(timer); request?.abort(); });
  return { open, page, search, status, result, failed, loading, filter, load };
}
