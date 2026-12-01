<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { NAlert, NButton, NSwitch } from 'naive-ui';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faRotateRight } from '@fortawesome/free-solid-svg-icons';
import PageHeader from '@/components/PageHeader.vue';
import { notificationSections } from '@/config/navigation';
import RequestState from '@/components/RequestState.vue';
import { notificationCategory } from '@/entities/user/notificationCategory';
import { configureNotification, notificationPreferences, type NotificationPreference } from '@/services/api/notificationCenter';

const store = useStore();
const owner = computed(() => store.getters['auth/user']?.id);
const preferences = ref<NotificationPreference[]>([]);
const loading = ref(false);
const saving = ref<string | null>(null);
const loadError = ref('');
const saveError = ref('');
let request: AbortController | undefined;

async function load() {
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  preferences.value = [];
  loadError.value = '';
  saveError.value = '';
  saving.value = null;
  loading.value = !!owner.value;
  if (!owner.value) return;
  try {
    const result = await notificationPreferences(signal);
    if (!signal.aborted) preferences.value = result;
  } catch {
    if (!signal.aborted) loadError.value = 'Не удалось загрузить настройки уведомлений.';
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}

async function save(preference: NotificationPreference, enabled: boolean) {
  const signal = request?.signal;
  if (!signal || signal.aborted || saving.value !== null || saveError.value) return;
  saving.value = preference.type;
  try {
    const result = await configureNotification(preference, enabled);
    if (!signal.aborted) preferences.value = result;
  } catch {
    if (!signal.aborted) saveError.value = 'Не удалось подтвердить изменение. Обновите настройки и попробуйте ещё раз.';
  } finally {
    if (!signal.aborted) saving.value = null;
  }
}

watch([owner, () => store.state.auth.revision], load, { immediate: true, flush: 'sync' });
onScopeDispose(() => request?.abort());
</script>

<template lang="pug">
page-header(page-title="Настройки уведомлений" :extra-links="notificationSections")
.container.page
  request-state(:loading="loading" :error="loadError" :empty="!preferences.length" @retry="load")
    section.settings-panel(aria-label="Категории уведомлений")
      n-alert(v-if="saveError" type="error" role="alert")
        p {{ saveError }}
        n-button(size="small" circle title="Обновить настройки" aria-label="Обновить настройки" @click="load")
          template(#icon)
            font-awesome-icon(:icon="faRotateRight" aria-hidden="true")
      ul
        li(v-for="preference in preferences" :key="preference.type")
          span.category-name
            font-awesome-icon(:icon="notificationCategory(preference.type).icon" fixed-width aria-hidden="true")
            | {{ notificationCategory(preference.type).label }}
          n-switch(:value="preference.enabled" :aria-label="notificationCategory(preference.type).label" :disabled="saving !== null || !!saveError" :loading="saving === preference.type" @update:value="save(preference, $event)")
</template>

<style scoped>
.settings-panel { max-width: 32rem; padding: .25rem 1rem; background: var(--bg-surface); border: 1px solid var(--border); border-radius: .5rem; }
ul { list-style: none; margin: 0; padding: 0; }
li { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .75rem 0; }
li + li { border-top: 1px solid var(--border); }
.category-name { display: inline-flex; align-items: center; gap: .75rem; }
.category-name svg { color: var(--text-muted); }
</style>
