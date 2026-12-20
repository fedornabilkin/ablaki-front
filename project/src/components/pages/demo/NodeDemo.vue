<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, reactive, ref, watch } from 'vue';
import { useStore } from 'vuex';
import AppDialog from '@/components/AppDialog.vue';
import WorldPresenceBadge from '@/components/pages/world/WorldPresenceBadge.vue';
import { advance, assign, build, cargo, complete, craft, gather, newDemo, send, sites, travel, variants, walk, type Variant } from '@/entities/demo/node';
import DemoLandscape from './DemoLandscape.vue';
import DemoActions from './DemoActions.vue';
import PanMap from './PanMap.vue';
import SettlementWorld from './SettlementWorld.vue';

const props = defineProps<{ variant: Variant }>();
const auth = useStore();
const signedIn = computed(() => auth.getters['auth/isAuthenticated']);
const training = ref(false);
const live = computed(() => props.variant === 'settlement' && signedIn.value && !training.value);
const landscapeSize = { width: 1000, height: 550 };
const sessions = reactive({
  settlement: newDemo('settlement'), workshop: newDemo('workshop'), islands: newDemo('islands'),
});
const d = computed(() => sessions[props.variant]);
const landmark = computed(() => {
  const site = sites.settlement[sessions.settlement.selected];
  return { x: landscapeSize.width * site.x / 100, y: landscapeSize.height * site.y / 100 };
});
const info = computed(() => variants[props.variant]);
const titles = { people: 'Персонажи на объекте', character: 'Пилигрим', stock: 'Хранилище', object: 'Об объекте', goal: 'Цель', reset: 'Начать заново?' };
type Sheet = keyof typeof titles;
const sheet = ref<Sheet | null>(null);
const now = ref(Math.floor(Date.now() / 1000));
function tick() {
  if (live.value) return;
  now.value = Math.floor(Date.now() / 1000);
  advance(d.value, now.value);
}
let timer: ReturnType<typeof setInterval>;
onMounted(() => { tick(); timer = setInterval(tick, 1000); });
onScopeDispose(() => clearInterval(timer));
watch([() => props.variant, live], () => { sheet.value = null; tick(); });
function reset() {
  sessions[props.variant] = newDemo(props.variant);
  sheet.value = null;
  tick();
}
const location = computed(() => d.value.here ? info.value.name : 'Солнечный');
const destination = computed(() => d.value.here ? 'Солнечный' : info.value.name);
const remaining = computed(() => Math.max(0, d.value.arriving - now.value));
const position = computed(() => {
  const part = d.value.arriving ? remaining.value / walk : 1;
  return (9 * (d.value.here ? 1 - part : part)).toLocaleString('ru-RU') + ', 10 м';
});
const sailed = computed(() => {
  const trip = d.value.voyage;
  return trip ? 1 - (trip.arrival - now.value) / cargo[trip.port].seconds : 0;
});
function go() {
  tick();
  travel(d.value, now.value);
  sheet.value = null;
}
function select(index: number) {
  const demo = d.value;
  if (demo.voyage) return;
  if (demo.variant === 'workshop' && (index === 0 || index === 1)) gather(demo, index);
  else demo.selected = index;
}
const management = ref<HTMLElement>();
async function selectOnMap(index: number) {
  select(index);
  if (index !== 2 && props.variant !== 'islands') return;
  await nextTick();
  const panel = management.value;
  if (panel && panel.getBoundingClientRect().bottom > window.innerHeight - 64) {
    panel.scrollIntoView({ block: 'center' });
  }
}
function adjust(delta: number) {
  d.value.quantity = Math.max(1, Math.min(5, d.value.quantity + delta));
}
const people = computed(() => ['Демикс', 'Янтарь', 'Север', ...(d.value.here && !d.value.arriving ? ['Пилигрим'] : [])]);
const inventory = computed(() => {
  const demo = d.value;
  if (demo.variant === 'islands') return [
    ['coins', 'Баланс', demo.coins + ' Cr'], ['arrow-up', 'Прибыль', '+' + demo.profit + ' Cr'], ['anchor', 'Рейсы', demo.delivered],
  ];
  return [
    ['tree', 'Дерево', demo.wood],
    demo.variant === 'settlement' ? ['mountain', 'Камень', demo.stone] : ['gem', 'Руда', demo.stone],
    demo.variant === 'settlement' ? ['users', 'Работники', demo.house ? 4 : 3] : ['cube', 'Слитки', demo.bars],
  ];
});
const figure = computed(() => d.value.variant === 'settlement' ? 'Лесной посёлок' : d.value.variant === 'workshop' ? 'Рудник' : 'Торговый порт');
</script>
<template lang="pug">
.container.node-demo(:class="variant")
  .line.demo-top
    nav.variants(aria-label="Варианты страницы объекта")
      span.badge Демо
      router-link(v-for="(item, key) in variants" :key="key" :to="'/demo/' + key")
        font-awesome-icon(:icon="item.icon" aria-hidden="true")
        | {{ item.label }}
    router-link.sq.quit(to="/" title="Выйти из демо" aria-label="Выйти из демо")
      font-awesome-icon(icon="times" aria-hidden="true")
  settlement-world(v-if="live" :key="auth.state.auth.revision" @training="training = true")
  template(v-else)
    .line.training(v-if="variant === 'settlement'")
      span.note Учебная карта · Двигайте пальцем или мышью
      button(v-if="signedIn" @click="training = false") Мой мир
      router-link(v-else to="/users/login") Войти в мир
    section.pane.node-heading(:aria-label="figure")
      .line
        .identity
          span.badge-icon
            font-awesome-icon(:icon="info.icon" aria-hidden="true")
          div
            h1 {{ info.name }}
            button.location(v-if="d.here && !d.arriving" @click="sheet = 'character'") Вы здесь
        .options
          world-presence-badge(:count="people.length" @click="sheet = 'people'")
          button.sq(aria-label="Об объекте" title="Об объекте" @click="sheet = 'object'")
            font-awesome-icon(icon="ellipsis-v" aria-hidden="true")
      .line.route(v-if="d.arriving || !d.here")
        button.where(@click="sheet = 'character'")
          font-awesome-icon(:icon="d.arriving ? 'person-walking' : 'map'" aria-hidden="true")
          | {{ d.arriving ? 'В пути · ' + destination : 'Вы в поселении «' + location + '»' }}
        strong(v-if="d.arriving") {{ remaining }} с
        button.primary(v-else @click="go")
          font-awesome-icon(icon="person-walking" aria-hidden="true")
          | Идти · {{ walk }} с
      .meter(v-if="d.arriving")
        i(:style="{ width: 100 * (1 - remaining / walk) + '%' }")
    .demo-grid
      .stage
        section.pane.board(:aria-label="'Карта · ' + info.name")
          pan-map(:key="variant" :fixed="variant !== 'settlement'" :area="landscapeSize" :focus="landmark" :label="info.name" v-slot="{ view }")
            .scene(:style="variant === 'settlement' ? { width: landscapeSize.width + 'px', transform: 'translate(' + (-view.x) + 'px,' + (-view.y) + 'px)' } : undefined")
              demo-landscape(:variant="variant" :house="d.house" :port="d.voyage?.port" :sailed="sailed")
              button.pin(v-for="(site, index) in sites[variant]" :key="site.label" :class="{ active: d.selected === index }" :style="{ left: site.x + '%', top: site.y + '%' }" :disabled="!!d.voyage" :aria-pressed="d.selected === index" @click="selectOnMap(index)")
                span
                  font-awesome-icon(:icon="site.icon" aria-hidden="true")
                  | {{ variant === 'settlement' && index === 2 && d.house ? 'Дом' : site.label }}
          button.resources(aria-label="Открыть хранилище" @click="sheet = 'stock'")
            span(v-for="[icon, label, amount] in inventory" :key="label" :title="String(label)")
              font-awesome-icon(:icon="icon" aria-hidden="true")
              span.name {{ label }}
              b {{ amount }}
        .desktop-tools
          button(@click="sheet = 'character'")
            font-awesome-icon(icon="user" aria-hidden="true")
            | Персонаж
          button(@click="sheet = 'stock'")
            font-awesome-icon(icon="box" aria-hidden="true")
            | Хранилище
          button(@click="sheet = 'object'")
            font-awesome-icon(icon="info-circle" aria-hidden="true")
            | Об объекте
      .management(ref="management")
        button.goal(:class="{ done: complete(d) }" @click="sheet = 'goal'")
          font-awesome-icon(:icon="complete(d) ? 'check-circle' : 'flag'" aria-hidden="true")
          span {{ complete(d) ? 'Цель выполнена' : info.goal }}
          font-awesome-icon(icon="chevron-right" aria-hidden="true")
        demo-actions(:demo="d" :now="now" @select="select" @assign="(i, delta) => assign(d, i, delta, now)" @build="build(d)" @craft="craft(d, $event)" @quantity="adjust" @ship="send(d, $event, now)")
      section.pane.journal
        h2
          font-awesome-icon(icon="scroll" aria-hidden="true")
          | Хроника
        ol
          li(v-for="(entry, i) in d.log" :key="i") {{ entry }}
      section.pane.explainer
        .line
          h2 Идея варианта
          button.sq(title="Начать заново" aria-label="Начать заново" @click="sheet = 'reset'")
            font-awesome-icon(icon="rotate" aria-hidden="true")
        p {{ info.idea }}
        p.note Пробные ресурсы и персонажи. Действия не влияют на ваш мир. Обновление страницы сбросит демо.
    nav.dock(aria-label="Управление демо")
      button(@click="sheet = 'character'")
        font-awesome-icon(icon="user" aria-hidden="true")
        | Персонаж
      button(@click="sheet = 'stock'")
        font-awesome-icon(icon="box" aria-hidden="true")
        | Склад
      button(@click="sheet = 'goal'")
        font-awesome-icon(icon="flag" aria-hidden="true")
        | Цель
      button(@click="sheet = 'reset'")
        font-awesome-icon(icon="rotate" aria-hidden="true")
        | Сбросить
    app-dialog(:show="!!sheet" :title="sheet ? titles[sheet] : ''" :style="{width: 'min(25rem, calc(100vw - 1.5rem))'}" @update:show="sheet = null")
      .demo-sheet
        template(v-if="sheet === 'character'")
          .line Место #[b {{ d.arriving ? 'В пути · ' + remaining + ' с' : location }}]
          .line Координаты #[b {{ position }}]
          .line Скорость #[b 1,5 м/с]
          .line До цели #[b {{ d.arriving ? remaining * 1.5 : 9 }} м]
          button.primary(v-if="!d.arriving" @click="go") Идти в «{{ destination }}» · {{ walk }} с
          button(@click="sheet = 'goal'") Задания и цели
        template(v-else-if="sheet === 'stock'")
          .line(v-for="[, label, amount] in inventory" :key="label") {{ label }} #[b {{ amount }}]
          p(v-if="d.voyage") В море · {{ cargo[d.voyage.port].title }} × {{ d.voyage.amount }}
          p(v-if="d.pick") Медная кирка · добыча руды ×2
        template(v-else-if="sheet === 'object'")
          .line {{ figure }} #[b {{ info.name }}]
          .line Доступ #[b Открыт]
          .line Координаты #[b 0, 10 м]
          .line Бюджет #[b {{ d.coins }} Cr]
          button(@click="sheet = 'stock'") Хранилище
          button(@click="sheet = 'reset'") Начать заново
        template(v-else-if="sheet === 'people'")
          .line(v-for="person in people" :key="person") {{ person }} #[span.note {{ person === 'Пилигрим' ? 'Вы' : 'На месте' }}]
        template(v-else-if="sheet === 'goal'")
          b {{ info.goal }}
          p {{ info.idea }}
          strong(v-if="complete(d)") Цель выполнена
          button.primary(@click="sheet = null") К карте
        template(v-else-if="sheet === 'reset'")
          p Сбросить только этот вариант? Остальные два сохранятся до перезагрузки страницы.
          button.primary(@click="reset") Сбросить демо
          button(@click="sheet = null") Отмена
</template>
<style lang="scss" src="./nodeDemo.scss"></style>
