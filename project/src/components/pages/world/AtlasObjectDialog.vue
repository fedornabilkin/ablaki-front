<script setup lang="ts">
import AppDialog from '@/components/AppDialog.vue';
defineProps<{ title: string; icon: string; locked: boolean }>();
const emit = defineEmits<{ close: [] }>();
</script>
<template lang="pug">
app-dialog.atlas-object-dialog(:show="true" :icon="icon" :title="title"
  :closable="!locked" :mask-closable="!locked" :close-on-esc="!locked"
  :style="{ width: 'min(29rem, calc(100vw - 1rem))' }" @update:show="!$event && !locked && emit('close')")
  template(#heading-extra)
    slot(name="heading-extra")
  slot
</template>
<style>
.atlas-object-dialog.n-card.n-modal { max-height:calc(100dvh - 5rem); min-width:0; overflow:hidden; }
.atlas-object-dialog.n-card > .n-card-header { padding-block:.45rem; border-bottom:1px solid var(--border); }
.atlas-object-dialog.n-card > .n-card__content { overflow:auto; overscroll-behavior:contain; padding-block:.75rem 1rem; }
.atlas-object-dialog .dialog-heading > svg { color:var(--primary); }
@media(max-width: 35rem) {
  .atlas-object-dialog.n-card.n-modal { width:100% !important; max-width:100%; margin:auto 0 0 !important; max-height:calc(100dvh - 1rem); transform-origin:center bottom !important; border-radius:1rem 1rem 0 0; }
  .atlas-object-dialog.n-card > .n-card__content { padding-bottom:calc(1rem + env(safe-area-inset-bottom)); }
}
</style>
