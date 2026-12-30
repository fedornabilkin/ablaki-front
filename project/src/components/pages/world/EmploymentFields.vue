<script setup lang="ts">
import WorldCreditInput from './WorldCreditInput.vue';
import WorldHelpHint from './WorldHelpHint.vue';
const enabled = defineModel<boolean>('enabled', {required:true});
const rate = defineModel<string>('rate', {required:true});
defineProps<{ unit:string; disabled:boolean }>();
</script>
<template lang="pug">
.employment-fields
  .line
    label
      input(type="checkbox" v-model="enabled" :disabled="disabled")
      | Наём
    world-help-hint(:label="'Условия найма · ' + unit")
      slot
      p При отключении найма ставка сохраняется.
  label.line
    span {{ unit }}, Cr
    world-credit-input(v-model:value="rate" exact :disabled="disabled || !enabled")
</template>
<style scoped>
.employment-fields {display:grid;gap:.3rem; min-width:0}
.line {display:flex;align-items:center;justify-content:space-between;gap:.5rem;min-height:42px}
.line label {display:flex;align-items:center;gap:.6rem;min-height:44px}
input {accent-color:var(--primary);width:20px;height:20px}
.line :deep(.n-input){max-width:8rem}
</style>
