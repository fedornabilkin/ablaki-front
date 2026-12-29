<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useStore } from 'vuex';
import AppDialog from '@/components/AppDialog.vue';
import BbCode from '@/components/BBCode.vue';
import MessageComposer from '@/components/MessageComposer.vue';
import { useSquareDiscussion } from '@/hooks/useSquareDiscussion';
import { date, field, type RecordData } from '@/services/api/portal';

const store = useStore();
const { topics, selected, thread, select, canReply, draft, submit, saving, sent, failure, check } = useSquareDiscussion(
  () => store.getters['auth/isAuthenticated'] ? store.getters['auth/user']?.id : undefined,
  () => store.state.auth.revision,
);
const reply = draft.text;
const discussion = thread.data;
const stream = ref<HTMLElement>();
const title = computed(() => field(discussion.value?.theme.title ?? selected.value?.title));
watch(stream, element => { if (element) element.scrollTop = element.scrollHeight; }, { flush: 'post' });
function author(item: RecordData) {
  const user = item.user as { username?: string } | undefined;
  return user?.username || 'Участник №' + field(item.user_id);
}
</script>
<template lang="pug">
section.square-topics(aria-label="Последние темы форума")
  p(v-if="topics.error.value" role="alert") {{ topics.error.value }}
    button(type="button" @click="topics.refresh") Повторить
  p(v-else-if="topics.loading.value && !topics.data.value.length" role="status") Загружаем темы…
  p(v-else-if="!topics.data.value.length") На доске пока нет тем.
  button.topic(v-else v-for="topic in topics.data.value" :key="topic.id" type="button" aria-haspopup="dialog" @click="select(topic)")
    strong {{ field(topic.title) }}
    small {{ topic.is_closed ? 'Закрыта · ' : '' }}{{ date(topic.last_comment_created_at || topic.created_at) }}
app-dialog(:show="!!selected" :title="title" icon="comments" :closable="!saving" :mask-closable="!saving" :close-on-esc="!saving" @update:show="!$event && select()")
  .square-thread
    small(v-if="sent" role="status") Ответ отправлен.
    p(v-if="thread.loading.value" role="status") Загружаем сообщения…
    p(v-else-if="thread.error.value" role="alert") {{ thread.error.value }}
      button(type="button" @click="check") Обновить сообщения
    template(v-else-if="discussion")
      .stream(ref="stream" role="region" aria-label="Последние сообщения" tabindex="0")
        p(v-if="!discussion.posts.length") Здесь пока нет сообщений.
        article(v-for="post in discussion.posts" :key="post.id")
          header
            strong {{ author(post) }}
            time {{ date(post.created_at) }}
          bb-code(:text="field(post.comment)")
      p(v-if="discussion.theme.is_closed") Тема закрыта для ответов.
      template(v-else-if="canReply")
        message-composer(id="square-reply" v-model="reply" :disabled="saving" :submit-disabled="!!failure" label="Ваш ответ" placeholder="Напишите ответ" @submit="submit")
        small(v-if="draft.storageError.value" role="alert") {{ draft.storageError.value }}
        p(v-if="failure" role="alert") {{ failure }} Перед повторной отправкой проверьте сообщения.
          button(type="button" @click="check") Проверить сообщения
      p(v-else) Войдите, чтобы ответить.
</template>
<style scoped>
.square-topics, .square-thread { display: grid; grid-template-columns: minmax(0, 1fr); gap: .55rem; }
.square-topics button, .square-thread button { cursor: pointer; min-height: 44px; border: 1px solid var(--border); background: var(--bg-surface-2); color: var(--text); border-radius: .55rem; padding: .5rem .75rem; }
.topic { display: grid; text-align: left; gap: .2rem; overflow-wrap: anywhere; }
.topic:hover, .topic:focus-visible { border-color: var(--primary); }
.topic small, time { font-size: .78rem; opacity: .8; }
.square-thread { overflow-wrap: anywhere; }
.stream { max-height: min(42dvh, 23rem); overflow: auto; overscroll-behavior: contain; }
article { padding-block: .6rem; border-bottom: 1px solid var(--border); }
article header { display: flex; flex-wrap: wrap; align-items: baseline; gap: .2rem .65rem; margin-bottom: .35rem; }
.square-thread :deep(.composer-input) { min-height: 4.5rem; height: 5rem; }
.square-thread :deep(.composer-tools button) { min-height: 44px; }
@media (max-width: 24rem) { .square-thread :deep(.composer-tools small) { display: none; } }
</style>
