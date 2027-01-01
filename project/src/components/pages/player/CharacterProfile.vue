<script setup lang="ts">
import ItemCellContent from '@/components/ItemCellContent.vue';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useStore } from 'vuex';
import { loadCharacterOverview } from '@/services/api/worldCharacter';
import { loadWorldScreen, worldError } from '@/services/api/world';
import { milestoneLabels } from '@/services/api/worldMvp';
import { startState } from '@/services/api/simpleWorld';
import { loadHousing } from '@/services/api/worldHousing';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { demoPath, type DemoLayout } from '@/entities/world/demoScreens';
import UserAvatar from '@/components/user/UserAvatar.vue';
import { loadNights } from '@/services/api/worldNights';
import WorldInnOffer from '../world/WorldInnOffer.vue';
import WorldCredits from '../world/WorldCredits.vue';
import WorldAutomationDiary from '../world/WorldAutomationDiary.vue';
import WorldQuotaNotice from '../world/WorldQuotaNotice.vue';

const props = defineProps<{ demoLayout?: DemoLayout }>();
const layout = computed(() => props.demoLayout ?? 1);
const store = useStore();
const user = computed(() => store.getters['auth/user']);
const session = computed(() => store.state.auth.revision);
const runner = useSimpleWorldCommand(computed(() => user.value.id + '.mvp'), session);
const overview = shallowRef<Awaited<ReturnType<typeof loadCharacterOverview>>>();
const home = shallowRef<Awaited<ReturnType<typeof startState>>>();
const lodging = shallowRef<Awaited<ReturnType<typeof loadHousing>>['current']>();
const profile = computed(() => overview.value?.economy);
const skills = computed(() => {
  const tracks = overview.value?.progression;
  return [...(tracks?.professions ?? []), ...(tracks?.craft ?? [])];
});
const sections = computed(() => [
  { id: 'skills', name: 'Навыки', icon: 'graduation-cap', count: skills.value.length },
  { id: 'food', name: 'Еда', icon: 'utensils', count: profile.value?.health.foods.filter(f => f.quantity).length },
  { id: 'goals', name: 'Задания', icon: 'flag', count: profile.value?.goals.filter(g => !g.claimed).length },
  { id: 'home', name: 'Ночлег', icon: 'bed' },
  { id: 'day', name: 'Дневник', icon: 'calendar-days' },
]);
const section = ref('skills');
watch(layout, value => { section.value = value === 3 ? 'goals' : 'skills'; }, { immediate:true });
const panels = computed(() => layout.value === 2 ? sections.value : sections.value.filter(t => t.id === section.value));
const writable = ref(false), loading = ref(false), error = ref(''), homeError = ref('');
const locked = computed(() => loading.value || runner.busy.value || !!runner.pending.value || !writable.value);
const inn = shallowRef<Awaited<ReturnType<typeof loadNights>>['publicInn']>();
const innError = ref('');
const innSite = computed(() => section.value === 'home' && !loading.value && !homeError.value && !lodging.value ? home.value?.id : undefined);
watch([innSite, session], ([site], _, onCleanup) => {
  inn.value = undefined;
  innError.value = '';
  if (!site) return;
  let current = true;
  onCleanup(() => { current = false; });
  loadNights(site, 1, '', 1).then(result => {
    if (current) inn.value = result.publicInn;
  }).catch(cause => { if (current) innError.value = worldError(cause); });
});
let generation = 0;
async function load() {
  const current = ++generation;
  loading.value = true; error.value = ''; homeError.value = ''; writable.value = false;
  overview.value = undefined; home.value = undefined; lodging.value = undefined;
  await Promise.all([
    loadCharacterOverview().then(value => {
      if (current === generation) overview.value = value;
    }).catch(cause => { if (current === generation) error.value = worldError(cause); }),
    startState().then(async site => {
      if (current !== generation || !site) return;
      home.value = site;
      await Promise.all([
        loadWorldScreen(site.id, true).then(page => {
          if (current === generation) writable.value = page.capabilities.world_write;
        }),
        loadHousing(site.id).then(result => { if (current === generation) lodging.value = result.current; }),
      ]);
    }).catch(cause => { if (current === generation) homeError.value = worldError(cause); }),
  ]);
  if (current === generation) loading.value = false;
}
async function act(type?: 'food' | 'goals/claim', code?: string) {
  if (runner.busy.value || loading.value || (type && locked.value)) return;
  const current = generation;
  const result = type ? await runner.submit('economy/' + type, type === 'food'
    ? { code, health_revision: profile.value?.health.revision } : { code }) : await runner.retry();
  if (result && current === generation) {
    await Promise.all([load(), store.dispatch('auth/fetchData').catch(() => undefined)]);
  }
}
watch(session, load, { immediate: true });
onScopeDispose(() => { generation++; });
</script>
<template lang="pug">
article.sheet(:class="'profile-' + layout")
  header.portrait
    user-avatar(:user="user" picture-only :size="layout === 1 ? 64 : 42" :online="false")
    .identity
      strong {{ user.username || user.login }}
      router-link(v-if="home" :to="'/world/atlas/' + home.id")
        font-awesome-icon(icon="tent" aria-hidden="true")
        |  {{ home.name }}
      router-link(v-else-if="!loading && !homeError" to="/world") Выбрать стоянку
    button.demo-tool(type="button" aria-label="Обновить персонажа" :disabled="loading || runner.busy.value" @click="load")
      font-awesome-icon(icon="rotate" :spin="loading")
  p(v-if="error || homeError" role="alert") {{ error || homeError }}
  p(v-if="runner.error.value" role="alert") {{ runner.error.value }}
  button.retry(v-if="runner.pending.value" type="button" :disabled="loading || runner.busy.value" @click="act()") Проверить результат
  template(v-if="profile && overview")
    .vitals
      button.vital(type="button" aria-label="Здоровье и еда" @click="section = 'food'")
        span
          font-awesome-icon(icon="apple-alt")
          |  {{ profile.health.hp }} / {{ profile.health.maximum }}
        progress(:value="profile.health.hp" :max="profile.health.maximum")
      router-link.vital(to="/balance" title="Баланс")
        world-credits(live exact :identity="session" :value="store.getters['auth/credits'] ?? profile.personalCredits")
    p(v-if="profile.health.disorderUntil") Расстройство до {{ new Date(profile.health.disorderUntil * 1000).toLocaleString('ru-RU') }}
    router-link.work(v-if="overview.work" :to="'/world/atlas/' + overview.work.node_id")
      font-awesome-icon(icon="hammer")
      | Стройка
      progress(:value="overview.work.worked_seconds" :max="overview.work.required_seconds")
      font-awesome-icon(icon="chevron-right")
    router-link.work(v-if="overview.progression.extractionWork" :to="'/world/atlas/' + overview.progression.extractionWork.nodeId")
      font-awesome-icon(icon="mountain")
      | {{ overview.progression.extractionWork.name }}
    nav.sections(v-if="layout !== 2" aria-label="Разделы персонажа")
      button(v-for="tab in sections" :key="tab.id" type="button" :aria-pressed="section === tab.id" :aria-label="tab.name" :title="tab.name" @click="section = tab.id")
        font-awesome-icon(:icon="tab.icon" aria-hidden="true")
        span {{ tab.name }}
        small(v-if="tab.count !== undefined") {{ tab.count }}
    template(v-for="panel in panels" :key="panel.id")
      button.folder(v-if="layout === 2" type="button" :aria-expanded="section === panel.id" @click="section = section === panel.id ? '' : panel.id")
        font-awesome-icon(:icon="panel.icon" aria-hidden="true")
        span {{ panel.name }}
        small {{ panel.count }}
        font-awesome-icon(icon="chevron-right" :rotation="section === panel.id ? 90 : undefined" aria-hidden="true")
      section.readout(v-if="section === panel.id" :aria-label="panel.name" aria-live="polite")
        h2(v-if="layout !== 2") {{ panel.name }}
        template(v-if="section === 'skills'")
          p(v-if="!skills.length") Опыта пока нет.
          .rows
            .row(v-for="(track,i) in skills" :key="i")
              b(:aria-label="'Уровень ' + track.level" title="Уровень") {{ track.level }}
              strong {{ track.name }}
              small {{ track.xp }} XP
        template(v-if="section === 'food'")
          p(v-if="!profile.health.foods.some(f => f.quantity)") В рюкзаке нет готовой еды.
          .foods(v-if="profile.health.foods.some(f => f.quantity)")
            item-cell-content.food(
              v-for="food in profile.health.foods.filter(f => f.quantity)" :key="food.code" :code="food.code"
              icon="utensils" :name="food.name" :quantity="food.quantity"
              :description="food.description || 'Восстанавливает ' + food.restore + ' HP'"
            )
              small +{{ food.restore }} HP
              button.eat(type="button" :disabled="locked || !food.canEat || !food.quantity" :aria-label="'Съесть ' + food.name" @click="act('food', food.code)") Съесть
          router-link(:to="demoLayout ? demoPath('backpack',demoLayout) : '/world/workspace/inventory'") Рюкзак →
        template(v-if="section === 'goals'")
          p(v-if="!profile.goals.length") Нет заданий.
          details(v-for="goal in profile.goals" :open="layout === 3 && !goal.claimed" :key="goal.code")
            summary {{ goal.code === 'day-1' ? 'Лагерь' : 'Ресурсы' }} · {{ goal.steps.filter(s => s.completed).length }} / {{ goal.steps.length }}
            p(v-for="step in goal.steps" :key="step.code") {{ step.completed ? '✓' : '○' }} {{ milestoneLabels[step.code] || step.code }} · {{ step.quantity }}/{{ step.required }}
            button.eat(v-if="!goal.claimed" type="button" :disabled="locked || !goal.canClaim" @click="act('goals/claim',goal.code)") Получить #[world-credits(:value="goal.credits")]
            small(v-else) Награда получена
            p(v-if="goal.blockedReason") {{ goal.blockedReason }}
        template(v-if="section === 'home'")
          router-link(v-if="lodging" :to="'/world/atlas/' + lodging.node_id") {{ lodging.node_name || (lodging.kind === 'house' ? 'Дом' : 'Шалаш') }} →
          p(v-else-if="innError" role="alert") {{ innError }}
          world-inn-offer(v-else-if="inn" :offer="inn")
          p(v-else-if="innSite && inn === undefined") Проверяем места…
          p(v-else-if="!loading && !homeError") Ночлег не назначен.
          router-link(to="/world/character?objects_page=1") Все объекты и хранилища →
        template(v-if="section === 'day'")
          world-automation-diary(:session="session")
          world-quota-notice(v-for="quota in profile.quotas" :key="quota.kind" :quota="quota" :server-time="profile.serverTime")
</template>
<style scoped>
.sheet,.readout,.identity,.rows { display:grid; gap:.55rem; min-width:0; }
.sheet { max-width:42rem; margin:auto; }
.portrait,.row,.work,.vitals,.vital { display:flex; gap:.65rem; align-items:center; min-width:0; }
.portrait,.readout,.vital,.work { background:var(--card); padding:.9rem; border:1px solid var(--thin); border-radius:1rem; }
.portrait { background:radial-gradient(ellipse at bottom left,var(--edge),transparent 82%),var(--card); position:relative; }
.identity { flex:1; gap:.15rem; }
.identity strong { font-size:1.2rem; }
.sheet a { color:var(--ink); }
.sheet p,.readout a { font-size:.86rem; margin:.2rem 0; }
.vital { color:#f4eeeb; flex:1; flex-wrap:wrap; justify-content:center; min-height:4rem; font-size:.95rem; font-weight:700; padding:.7rem; }
.vital svg { color:var(--good); }
progress { accent-color:var(--good); height:.4rem; width:100%; min-width:0; }
button,summary { font:inherit; cursor:pointer; color:inherit; }
button:disabled { opacity:.55; cursor:default; }
.sections { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:.35rem; }
.sections button { border:1px solid var(--thin); border-radius:.8rem; background:var(--card); min-height:48px; display:flex; align-items:center; justify-content:center; gap:.35rem; }
.sections button[aria-pressed=true],.eat,.retry { background:var(--wash); color:var(--ink); border:1px solid var(--edge); }
.sections span,.sections small { display:none; }
h2 { font-size:1rem; margin:0 0 .25rem; }
.row { padding:.55rem 0; font-size:.85rem; border-top:1px solid var(--thin); }
.row strong { flex:1; }
.row b { display:grid; place-items:center; border-radius:50%; width:2rem; height:2rem; background:var(--wash); color:var(--ink); }
small { color:var(--muted); font-variant-numeric:tabular-nums; }
.eat,.retry,summary { padding:.55rem; min-height:44px; border-radius:.6rem; }
.profile-1 .rows { grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr)); }
.profile-1 .rows .row { display:grid; grid-template-columns:auto 1fr; gap:.3rem; padding:.6rem; border:1px solid var(--thin); border-radius:.7rem; background:#ffffff04; }
.profile-1 .row b { grid-row:1; grid-column:1; }
.profile-1 .rows .row strong { grid-column:1 / -1; grid-row:2; font-size:.8rem; hyphens:auto; }
.profile-1 .rows .row small { grid-column:2; grid-row:1; }
.profile-1 .portrait { background:linear-gradient(90deg,#141311fa 0%,#1a1109bb 50%,#18131033),url('@/assets/world/demo-dusk.svg') center / cover; min-height:7rem; }
.profile-1 .portrait :deep(.n-avatar) { border:2px solid var(--ink); color:white; background:#392616; font-size:1.75rem; }
.foods { display:grid; gap:.4rem; grid-template-columns:repeat(auto-fill,minmax(min(100%,7rem),1fr)); }
.foods :deep(.food) { display:grid; gap:.3rem; padding:.35rem; border:1px solid var(--thin); border-radius:.6rem; text-align:center; grid-template-rows:1fr auto auto; }
.folder { display:grid; grid-template-columns:1.3rem 1fr auto 1rem; text-align:left; align-items:center; gap:.75rem; background:var(--card); padding:.75rem; border:1px solid var(--thin); border-radius:.7rem; }
.folder[aria-expanded=true] { border-color:var(--edge); color:var(--ink); }
.profile-2 .vital { border:0; min-height:44px; padding:.4rem; }
.profile-2 .vital progress { display:none; }
.profile-2 .portrait,.profile-3 .portrait { border:0; background:none; padding:.2rem; }
.profile-3 .portrait { order:1; }
.profile-3 .sections { order:2; position:sticky; bottom:calc(var(--mobile-nav-height, 0px) + .4rem); background:var(--card); border-radius:1rem; box-shadow:0 4px 16px #0006; }
.profile-3 .readout { min-height:10rem; align-content:start; }
.profile-3 details { border-top:1px solid var(--thin); }
.profile-3 summary { color:var(--ink); font-weight:600; }
.profile-3 details p { padding:.35rem .5rem; border-left:2px solid var(--edge); }
@media(min-width:32rem){ .profile-1 .sections button { flex-direction:column; padding:.6rem; } .profile-1 .sections span { display:block; font-size:.75rem; } }
</style>
