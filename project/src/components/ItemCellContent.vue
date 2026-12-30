<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { itemDescription } from '@/entities/craft/itemDescription';
import AppPopover from './AppPopover.vue';
import ItemArt from './ItemArt.vue';

// Keep help outside the primary action, including disabled buttons and draggable slots.
defineOptions({ inheritAttrs: false });
const props = withDefaults(defineProps<{
  as?: 'button' | 'div' | 'router-link'; name?: string; code?: string; icon?: string; description?: string;
  quantity?: number; required?: number; countLabel?: string; marker?: number;
  /** Omit for two lines, pass zero to keep the full caption in detail panels. */
  lines?: number; infoLabel?: string; hideInfo?: boolean;
}>(), { as: 'div', lines: 2, countLabel: 'В наличии' });
const open = ref(false);
const details = computed(() => itemDescription(props.description));
watch(() => [props.name, props.code, props.hideInfo], () => { open.value = false; });
const count = computed(() => props.required === undefined ? '×' + props.quantity : props.quantity + ' / ' + props.required);
const amount = computed(() => props.required === undefined ? props.countLabel + ': ' + props.quantity + ' шт.' : 'Есть / нужно: ' + count.value);
</script>
<template lang="pug">
.item-card
  component(:is="as" v-bind="$attrs")
    span.item-cell-content(v-if="name || icon || code")
      span.item-cell-top
        span.item-picture
          slot(name="art")
            item-art(:code="code" :icon="icon")
        strong.item-amount(v-if="quantity !== undefined" :class="{ wide: count.length > 4, long: count.length > 8 }" :aria-label="amount" :title="amount") {{ count }}
        small.item-amount(v-else-if="marker !== undefined") {{ marker }}
      strong.item-cell-name(:title="name" :style="{ WebkitLineClamp: lines > 0 ? lines : undefined }") {{ name }}
    slot
  app-popover(v-if="name && !hideInfo" v-model:show="open" trigger="click" placement="bottom" width="18rem")
    template(#trigger)
      button.item-info(type="button" :aria-label="infoLabel || 'Описание: ' + name" :title="name" :aria-expanded="open" @keydown.esc.stop="open = false" @pointerdown.stop @click.stop)
        font-awesome-icon(icon="info-circle" aria-hidden="true")
    .item-details
      strong {{ name }}
      p(v-if="details && details !== name") {{ details }}
      span(v-if="quantity !== undefined") {{ amount }}
      slot(name="info")
</template>
<style scoped>
.item-card { position:relative; display:grid; grid-template-columns:minmax(0,1fr); min-width:0; }
.item-card > :first-child { box-sizing:border-box; width:100%; min-width:0; }
.item-cell-content { width:100%; min-width:0; display:grid; grid-template-columns:minmax(0,1fr); gap:.3rem; text-align:center; }
.item-cell-top { min-height:3.25rem; position:relative; display:grid; align-items:end; justify-items:center; }
.item-picture { display:grid; place-items:center; width:100%; padding-right:1rem; box-sizing:border-box; color:var(--primary); font-size:1.55rem; min-height:3rem; }
.item-amount { position:absolute; bottom:0; right:0; max-width:100%; box-sizing:border-box; padding:.1rem .22rem; border-radius:.35rem; background:#141311e8; color:#fff; font:600 .78rem/1.2 system-ui,sans-serif; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.item-amount.wide { font-size:.71rem; }
.item-amount.long { position:relative; justify-self:end; }
.item-cell-name { display:-webkit-box; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:anywhere; hyphens:auto; font-size:.8rem; line-height:1.25; }
.item-info { position:absolute; top:0; right:0; z-index:1; display:grid; place-items:center; width:2rem; height:2rem; padding:0; border:0; border-radius:50%; font-size:1rem; color:var(--text-muted); background:transparent; cursor:pointer; touch-action:manipulation; }
.item-info:hover,.item-info[aria-expanded=true] { color:var(--primary); }
.item-info:focus-visible { outline:2px solid var(--primary); outline-offset:-2px; }
.item-details { display:grid; gap:.35rem; font-size:.875rem; overflow-wrap:anywhere; max-height:50svh; overflow-y:auto; }
.item-details p,.item-details :slotted(p) { margin:0; }
</style>
