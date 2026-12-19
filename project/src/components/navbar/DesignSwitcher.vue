<script setup lang="ts">
import { ref } from 'vue';
import { faPalette } from '@fortawesome/free-solid-svg-icons';
import AppDialog from '@/components/AppDialog.vue';
import { currentDesign, designs, selectDesign, type Design } from '@/theme/design';

const open = ref(false);
function choose(id: Design) {
  selectDesign(id);
  open.value = false;
}
</script>
<template lang="pug">
button.design-trigger(type="button" aria-label="Дизайн" aria-haspopup="dialog" :aria-expanded="open" title="Выбрать дизайн" @click="open = true")
  font-awesome-icon(:icon="faPalette" aria-hidden="true")
  span Дизайн
app-dialog(v-model:show="open" title="Дизайн сайта" :style="{ width: 'min(26rem, calc(100vw - 1.5rem))' }")
  .choices
    button.choice(v-for="option in designs" :key="option.id" type="button" :aria-pressed="currentDesign === option.id" @click="choose(option.id)")
      span.preview(:class="option.id" aria-hidden="true")
        span
        span
        span
        span
      span
        strong {{ option.name }}
        small {{ option.detail }}
      font-awesome-icon(v-if="currentDesign === option.id" icon="check" aria-hidden="true")
</template>
<style scoped lang="scss">
button { background: var(--bg-surface-2); color: var(--text); border: 1px solid var(--border); border-radius: var(--control-radius); cursor: pointer; }
button:hover, button[aria-pressed=true], button[aria-expanded=true] { border-color: var(--primary); background: var(--primary-soft); }
button > svg { color: var(--primary); font-size: 1rem; }
.design-trigger { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 2.75rem; min-height: 2.75rem; padding: 0 .75rem; gap: .5rem; font-size: .875rem; font-weight: 600; }
.choices { display: grid; gap: .75rem; }
.choice { display: grid; grid-template-columns: auto 1fr 1rem; align-items: center; text-align: left; gap: .75rem; padding: .75rem; }
strong, small { display: block; }
small { color: var(--text-muted); margin-top: .25rem; font-size: .8125rem; line-height: 1.4; }
.preview { display: grid; gap: 3px; width: 4.5rem; height: 3.25rem; background: var(--bg-base); padding: 5px; border-radius: .25rem; grid-template-columns: 2fr 1fr; grid-template-rows: 4px 1fr 1fr; }
.preview span { background: var(--input-border); border-radius: 1px; }
.preview span:first-child { grid-column: 1 / -1; background: var(--primary); }
.panorama span:nth-child(2) { grid-column: 1 / -1; background: linear-gradient(110deg, var(--border), var(--primary)); }
.columns span:nth-child(3) { grid-row: span 2; background: var(--primary); }
.compact { grid-template-columns: 1fr; grid-template-rows: 4px repeat(3, 1fr); }
@media (max-width: 47.99rem) {
  .design-trigger { padding: 0; }
  .design-trigger span { display: none; }
}
@media (max-width: 23rem) {
  .preview { width: 3rem; height: 2.5rem; }
  .choice { padding: .5rem; gap: .5rem; }
}
</style>
