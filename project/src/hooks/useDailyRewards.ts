import { useToasts } from '@/hooks/useToasts';
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue';
import { useStore } from 'vuex';

import { claimDaily, errorText } from '@/services/api/portal';
import { dailyAvailability, type DailyAvailability } from '@/services/api/community';
import { usePageRequest } from '@/hooks/usePageRequest';

const rewardChanged = 'ablakin:daily-reward';
export function useDailyRewards() {
  const store = useStore();
  const message = useToasts();
  const session = computed(() => store.state.auth.revision);
  const available = usePageRequest<DailyAvailability>(() => store.getters['auth/isAuthenticated'] ? dailyAvailability() : Promise.resolve({ items: [], refresh_at: 0 }), { items: [], refresh_at: 0 }, [session]);
  const claiming = ref<'bonus' | 'rating' | null>(null);
  let disposed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  function refresh() { if (!claiming.value && !available.loading.value) void available.refresh(); }
  let checkedAt = 0, backgrounded = false;
  watch(available.data, data => { checkedAt = data.refresh_at ? Date.now() : 0; });
  function visibility() { if (document.visibilityState === 'hidden') backgrounded = true; }
  function focus() {
    // A brief focus change within a visible transfer sheet does not affect reward eligibility.
    const now = Date.now();
    const fresh = checkedAt && now >= checkedAt && now - checkedAt < 60000
      && !available.error.value && now < available.data.value.refresh_at * 1000;
    if (!backgrounded && fresh && document.querySelector('[data-defer-reward-focus]')) return;
    backgrounded = false;
    refresh();
  }
  onMounted(() => {
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', focus);
    window.addEventListener(rewardChanged, refresh);
    timer = setInterval(() => { if (available.data.value.refresh_at && Date.now() >= available.data.value.refresh_at * 1000) refresh(); }, 30000);
  });
  onScopeDispose(() => {
    disposed = true; clearInterval(timer);
    if (typeof window !== 'undefined') {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', focus);
      window.removeEventListener(rewardChanged, refresh);
    }
  });
  async function claim(kind: 'bonus' | 'rating') {
    if (claiming.value || !store.getters['auth/isAuthenticated']) return;
    claiming.value = kind;
    const revision = session.value;
    const current = () => !disposed && revision === session.value;
    try {
      const received = await claimDaily(kind);
      if (!current()) return;
      available.data.value = { ...available.data.value, items: available.data.value.items.filter(item => item.id !== kind) };
      window.dispatchEvent(new Event(rewardChanged));
      message[received ? 'success' : 'info'](received ? 'Ежедневная награда получена.' : 'Эта награда сегодня уже получена.');
      await available.refresh();
      if (!current()) return;
      try { await store.dispatch('auth/fetchData', { fresh: true }); }
      catch { if (current()) message.warning('Награда обработана, но счёт не обновился. Обновите профиль.'); }
    } catch (cause) { if (current()) message.error(errorText(cause)); }
    finally { claiming.value = null; }
  }
  return { available, claiming, claim };
}
