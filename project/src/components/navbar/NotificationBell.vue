<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { NButton, NAlert } from 'naive-ui';
import AppPopover from '@/components/AppPopover.vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faBell, faCheckDouble, faGear, faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { notificationBadge } from '@/services/api/notificationCenter';
import { useNotificationInbox } from '@/store/notificationInbox';
import NotificationItem from '@/components/user/NotificationItem.vue';
const inbox = useNotificationInbox();
const visibleItems = computed(() => inbox.items.filter(item => item.type !== 'absence' || item.read_at === null));
const panel = ref<HTMLElement | null>(null), button = ref<InstanceType<typeof NButton> | null>(null);
watch(() => inbox.open, value => { if (value) void nextTick(() => panel.value?.focus({ preventScroll: true })); });
function close() { inbox.open = false; void nextTick(() => button.value?.$el?.focus()); }
</script>
<template lang="pug">
app-popover(v-if="inbox.owner" v-model:show="inbox.open" trigger="click" placement="bottom-end" width="25rem" :style="{ padding: 0, '--popover-max-height': 'min(70dvh, 40rem)' }")
  template(#trigger)
    n-button.bell-button(ref="button" quaternary circle :aria-label="`Уведомления: ${inbox.count} непрочитанных`" :aria-expanded="inbox.open")
      span.bell-symbol(:class="{ 'has-unread': inbox.count > 0 }" aria-hidden="true")
        font-awesome-icon(:icon="faBell")
        span.notification-badge(v-if="inbox.count") {{ notificationBadge(inbox.count) }}
  section.notification-panel(ref="panel" tabindex="-1" aria-label="Уведомления" @keydown.esc.stop.prevent="close")
    .notification-heading
      h2 Уведомления
      router-link.settings-link(to="/notifications/settings" title="Настройки уведомлений" aria-label="Настройки уведомлений" @click="inbox.open = false")
        font-awesome-icon(:icon="faGear" aria-hidden="true")
      n-button(v-if="inbox.count || inbox.readAllKey" quaternary circle size="small" title="Прочитать все" aria-label="Прочитать все" :disabled="inbox.writing" @click="inbox.mark()")
        font-awesome-icon(:icon="faCheckDouble" aria-hidden="true")
    n-alert(v-if="inbox.loadError || inbox.actionError" type="warning") {{ inbox.loadError || inbox.actionError }}
    n-button(v-if="inbox.loadError" circle size="small" title="Повторить загрузку уведомлений" aria-label="Повторить загрузку уведомлений" :loading="inbox.loading" @click="inbox.load()")
      template(#icon)
        font-awesome-icon(:icon="faRotateRight" aria-hidden="true")
    p(v-if="!visibleItems.length && !inbox.loading && !inbox.loadError") Уведомлений пока нет.
    notification-item(v-for="item in visibleItems" :key="item.id" :item="item" @navigate="inbox.open = false")
    n-button(v-if="inbox.next" size="small" :loading="inbox.loading" @click="inbox.load(true)") Показать ещё
    router-link.all-link(to="/notification" @click="inbox.open = false") Все уведомления
</template>
<style scoped>
.bell-button { width: 2.75rem; height: 2.75rem; }
.bell-symbol { position: relative; display: inline-flex; font-size: 1rem; }
.bell-symbol.has-unread { font-size: 1.5rem; }
.notification-badge { position: absolute; top: -.45rem; right: -.65rem; display: grid; place-items: center; min-width: 1.125rem; height: 1.125rem; padding-inline: .18rem; box-sizing: border-box; border-radius: 999px; background: #c62837; color: white; box-shadow: 0 0 0 2px var(--bg-surface); font-size: .6875rem; font-weight: 700; line-height: 1; }
.notification-panel { box-sizing: border-box; width: 100%; min-width: 0; padding: .5rem .75rem; overflow-wrap: anywhere; }
.notification-heading { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; padding-bottom: .35rem; }
.notification-heading h2 { min-width: 0; margin: 0 auto 0 0; font-size: 1rem; }
.settings-link { display: inline-grid; place-items: center; width: 1.75rem; height: 1.75rem; border-radius: 50%; color: inherit; }
.settings-link:hover, .settings-link:focus-visible { background: var(--primary-soft); }
.all-link { display: block; padding: .5rem; text-align: center; color: var(--primary); }
</style>
