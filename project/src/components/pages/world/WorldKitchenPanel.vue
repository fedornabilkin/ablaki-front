<script setup lang="ts">
import WorldDistrictAid from './WorldDistrictAid.vue';
import WorldFreight from './WorldFreight.vue';
import WorldPantry from './WorldPantry.vue';
import type { PantryAction } from '@/services/api/worldPantry';
import WorldTravelNotice from './WorldTravelNotice.vue';
import WorldSectionHeading from './WorldSectionHeading.vue';
import WorldPanel from './WorldPanel.vue';
import WorldStat from './WorldStat.vue';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { NAlert, NButton, NSpin } from 'naive-ui';
import { loadKitchen } from '@/services/api/worldKitchen';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { useServerClock } from '@/hooks/useServerClock';
import { worldError } from '@/services/api/world';
import { formatExactCredits } from '@/entities/world/credits';
import { worldActionButtonTheme } from '@/entities/world/theme';
import WorldCountdown from './WorldCountdown.vue';
import WorldHelpHint from './WorldHelpHint.vue';
const props = defineProps<{ nodeId: number; owner: number; session: number; writable: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const state = ref<Awaited<ReturnType<typeof loadKitchen>> | null>(null), error = ref(''), notice = ref(''), loading = ref(false);
const runner = useSimpleWorldCommand(computed(() => `${props.owner}.kitchen`), computed(() => props.session));
const now = useServerClock(computed(() => state.value?.serverTime));
const counter = computed(() => !!(state.value?.offer || state.value?.stock));
const expired = computed(() => !!state.value?.stock?.expiresAt && now.value >= state.value.stock.expiresAt);
const open = computed(() => state.value?.current && now.value < state.value.current.endsAt && !state.value.used);
let generation = 0, nextWindowCheck = 0;
async function load() {
  const current = ++generation; loading.value = true; error.value = '';
  try { const result = await loadKitchen(props.nodeId); if (current === generation) state.value = result; }
  catch (cause) { if (current === generation) error.value = worldError(cause); }
  finally { if (current === generation) loading.value = false; }
}
async function pantry(action?: PantryAction, token?: string, keep?: number) {
  if (!props.writable || !state.value || loading.value || runner.busy.value) return;
  const current = generation;
  notice.value = '';
  const result = action ? await runner.submit('economy/food', { code: 'dry-carrot', kitchen_node_id: props.nodeId, action, token, ...(keep ? { keep } : {}) }) : await runner.retry();
  if (generation !== current) return;
  if (result) {
    const messages: Record<string,string> = { aid_join: 'Участие подтверждено.', aid_leave: 'Участие прекращено.', carry: 'Морковь закреплена за рейсом.', list: 'Порция выставлена.', withdraw: 'Порция снята с продажи.', cancel: 'Отменено без списания.',
      dispatch: 'Рейс открыт. Дождитесь заказа в столовой и обновите рейс.', haul: 'Перевозчик отправился в путь.', unpack: 'Порция съедена.',
      book: 'Заказ принят. Сумма зарезервирована до доставки.', recall: 'Отмена подтверждена. Резерв снят.',
      eat: 'Порция съедена.', dry: 'Сушка начата.', buy: 'Подтвердите покупку после отсчёта.',
      finish: result.paid_cr ? 'Порция куплена за ' + formatExactCredits(result.paid_cr) + ' Cr.' : 'Готово 4 порции.' };
    if (result.pantry_action === 'deliver' || result.pantry_action === 'serve') {
      const sum = formatExactCredits(String(result.paid_cr));
      notice.value = result.pantry_action === 'deliver' ? 'Морковь принята. Получено ' + sum + ' Cr.' : 'Порция съедена. Списано ' + sum + ' Cr.';
    } else notice.value = messages[String(result.pantry_action)];
    if (['finish','eat','serve','deliver','carry','cancel','haul','book','recall','unpack'].includes(String(result.pantry_action))) emit('changed');
  }
  if (!runner.pending.value) void load();
}
async function eat(code?: string, buy = false, elixir = false) {
  if (!code && runner.pending.value?.body?.code === 'dry-carrot') return pantry();
  if (!state.value) return; const current = generation;
  const { current: window, offer, health } = state.value;
  if (buy && (!offer || !window || expired.value)) return;
  const aid = state.value.aid?.quote;
  const share = buy && aid?.status === 'available' ? aid.share : null;
  const purchase = buy && offer && window ? { purchase: { unit_price: offer.price, starts_at: window.startsAt, ...(share ? { share } : {}) } } : {};
  notice.value = '';
  const buyingElixir = elixir || (!code && runner.pending.value?.path === 'economy/buy-elixir');
  const result = elixir && state.value.elixir ? await runner.submit('economy/buy-elixir', { node_id: props.nodeId, unit_price: state.value.elixir.price }) : code ? await runner.submit('economy/food', { code: share ? 'district-meal' : code, health_revision: health.revision, kitchen_node_id: props.nodeId, ...purchase }) : await runner.retry();
  if (current !== generation) return;
  if (result) {
    const assisted = result.serving as { share?: string; personal?: string } | undefined;
    notice.value = assisted?.share ? `Списано ${formatExactCredits(assisted.personal)} Cr. Доплата района ${formatExactCredits(assisted.share)} Cr.` : buyingElixir ? `Эликсир в рюкзаке. Оплачено ${formatExactCredits(result.paid_cr)} Cr.` : result.paid_cr ? `Порция съедена. Оплачено ${formatExactCredits(result.paid_cr)} Cr.` : 'Приём пищи завершён. Порция списана из рюкзака.';
    emit('changed');
  }
  if (!runner.pending.value) void load();
}
watch(() => [props.nodeId, props.session, props.owner], () => { state.value = null; notice.value = ''; nextWindowCheck = 0; void load(); }, { immediate: true });
// Only reconcile the displayed trip once at its server ETA. Reopening always reads a fresh snapshot.
let checkedTrip = '', checkedFreight = '';
watch(now, () => {
  const trip = state.value?.freight?.trip;
  const due = trip?.readyAt && !trip.haul ? trip.readyAt : trip?.until;
  const key = [props.session, props.nodeId, trip?.state, due].join('.');
  if (due && now.value >= due + (trip?.state === 'walking' ? 5 : 1) && checkedFreight !== key
    && !loading.value && !runner.busy.value && !runner.pending.value) {
    checkedFreight = key;
    void load();
    return;
  }
  const cargo = state.value?.pantry?.cargo;
  if (cargo?.state === 'walking' && now.value >= cargo.arrivesAt && checkedTrip !== cargo.token
    && !loading.value && !runner.busy.value && !runner.pending.value) {
    checkedTrip = cargo.token;
    void load();
  }
});
watch(now, () => { if (now.value >= nextWindowCheck && !loading.value && state.value && ((state.value.current && now.value >= state.value.current.endsAt) || (!state.value.current && state.value.next && now.value >= state.value.next.startsAt))) { nextWindowCheck = now.value + 10; void load(); } });
onScopeDispose(() => { generation++; });
</script>
<template lang="pug">
world-panel.kitchen-panel(:aria-label="counter ? 'Меню столовой' : 'Полевая кухня'")
  world-section-heading.kitchen-heading(:title="counter ? 'Меню столовой' : 'Полевая кухня'" icon="utensils" level="h3")
    world-help-hint(label="Расписание питания")
      p Завтрак 06:00–10:00 · обед 12:00–16:00 · ужин 18:00–22:00, время Москвы.
      p Один приём пищи в каждом окне на всех кухнях мира. Блюда из рюкзака здесь восстанавливают больше здоровья. Ограничение повторов еды из рюкзака не применяется, пищевое расстройство и ночная болезнь сохраняются до выздоровления.
  world-travel-notice(v-if="runner.error.value && runner.travelNode.value" :node-id="runner.travelNode.value" :session="session")
  n-alert(closable v-else-if="error || runner.error.value" type="error") {{ error || runner.error.value }}
  n-button(v-if="error" :disabled="loading" @click="load") Повторить загрузку кухни
  n-spin(v-if="loading && !state" size="small")
  template(v-if="state")
    strong {{ state.current ? `${state.current.name}${state.used ? ' уже использован' : ''}` : 'Сейчас перерыв' }}
    world-stat.kitchen-health(label="Здоровье" icon="plus") {{ state.health.hp }} / {{ state.health.maximum }}
    p(v-if="!open && state.next") {{ state.next.name }} через #[world-countdown(:until="state.next.startsAt" :server-time="state.serverTime")]
    template(v-if="state.stock")
      p(v-if="!state.stock.available || expired" role="status") Готовых порций пока нет.
      p(v-else-if="state.stock.expiresAt") В наличии {{ state.stock.available }} · годно ещё #[world-countdown(:until="state.stock.expiresAt" :server-time="state.serverTime")]
      n-button(v-if="!state.offer || expired" size="small" :disabled="loading" @click="load") Проверить наличие
    .kitchen-menu(v-if="state.offer && !expired")
      article
        strong {{ state.offer.name }}
        span +{{ state.offer.restore }} HP · {{ formatExactCredits(state.offer.price) }} Cr за порцию
        small(v-if="state.aid?.quote?.status === 'available'") С вас {{ formatExactCredits(state.aid.quote.personal) }} Cr · район {{ formatExactCredits(state.aid.quote.share) }} Cr
        small(v-else-if="state.aid?.quote?.status === 'funds'") В кассе не хватает средств на доплату.
        small(v-else-if="state.aid?.quote?.status === 'limit'") Лимит доплат за питание исчерпан.
        n-button(:theme-overrides="worldActionButtonTheme" type="primary" :disabled="!writable || !open || runner.busy.value || !!runner.pending.value || loading" @click="eat(state.offer.code, true)") Купить и поесть
    .kitchen-menu(v-if="state.elixir")
      article
        strong Эликсир самостоятельности
        span {{ state.elixir.seconds / 3600 }} ч автономной работы · {{ formatExactCredits(state.elixir.price) }} Cr
        n-button(:theme-overrides="worldActionButtonTheme" :disabled="!writable || runner.busy.value || !!runner.pending.value || loading" @click="eat(undefined, false, true)") Купить эликсир
    h4(v-if="counter") Еда из своего рюкзака
    .kitchen-menu
      article(v-for="food in state.health.foods" :key="food.code")
        strong {{ food.name }}
        span +{{ food.kitchenRestore }} HP · порций {{ food.quantity }}
        n-button(:theme-overrides="worldActionButtonTheme" type="primary" :loading="runner.busy.value" :disabled="!writable || !open || !food.quantity || runner.busy.value || !!runner.pending.value || loading" @click="eat(food.code)")
          template(#icon)
            font-awesome-icon(icon="utensils" aria-hidden="true")
          | Поесть
    world-district-aid(v-if="state.aid" :aid="state.aid" :disabled="!writable || loading || runner.busy.value || !!runner.pending.value" @act="pantry")
    world-freight(v-if="state.freight" :freight="state.freight" :now="now" :server-time="state.serverTime" :open="!!open" :disabled="!writable || loading || runner.busy.value || !!runner.pending.value" @act="pantry" @refresh="load")
    world-pantry(v-if="state.pantry" :shelf="state.pantry" :now="now" :server-time="state.serverTime" :open="!!open" :disabled="!writable || loading || runner.busy.value || !!runner.pending.value" @act="pantry" @refresh="load")
    n-button(v-if="runner.pending.value"  :disabled="runner.busy.value" @click="eat()") Проверить результат
    p(v-if="notice" role="status") {{ notice }}
</template>
<style scoped>
.kitchen-panel h3, .kitchen-panel p { margin: 0; }.kitchen-menu { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 15rem)); gap: .75rem; }.kitchen-menu article { display: grid; gap: .6rem; padding: .8rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--bg-base); }.kitchen-menu span { color: var(--text-muted); font-size: .85rem; }.kitchen-menu .n-button { justify-self: start; }.kitchen-health { max-width: 15rem; }
@media(max-width: 47.99rem) { .kitchen-panel { border-inline: 0; border-radius: 0; } }
</style>
