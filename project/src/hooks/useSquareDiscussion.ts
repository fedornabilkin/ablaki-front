import { computed, onScopeDispose, ref } from 'vue';
import { detail, errorText, list, mutate, type RecordData } from '@/services/api/portal';
import { forumDraftKey, useForumDraft } from './useForumDraft';
import { usePageRequest } from './usePageRequest';

export function useSquareDiscussion(account: () => number | undefined, revision: () => number) {
  const session = revision();
  let disposed = false;
  onScopeDispose(() => { disposed = true; });
  const current = () => !disposed && session === revision();
  const topics = usePageRequest(async () => {
    const page = await list('forum-theme', 1, { sort: '-last_comment_created_at', 'per-page': 5 });
    return page.items.slice(0, 5);
  }, [] as RecordData[]);

  const selected = ref<RecordData>();
  const saving = ref(false), sent = ref(false), failure = ref('');
  const draft = useForumDraft(computed(() => selected.value ? forumDraftKey(account(), 'reply:' + selected.value.id) : ''));
  const thread = usePageRequest(async () => {
    const topic = selected.value;
    if (!topic) return null;
    const theme = await detail('forum-theme/' + topic.id);
    if (!current() || selected.value !== topic) return null;
    if (theme.id !== topic.id) throw new Error('invalid-response');
    const page = await list('forum-comment', 1, {
      'filter[theme_id]': topic.id, sort: '-created_at', expand: 'user', 'per-page': 10,
    });
    if (page.items.some(item => Number(item.theme_id) !== topic.id)) throw new Error('invalid-response');
    return { theme, posts: page.items.slice(0, 10).reverse() };
  }, null, [selected]);
  const canReply = computed(() => current() && !!account() && !thread.loading.value && !thread.error.value
    && thread.data.value?.theme.id === selected.value?.id && thread.data.value?.theme.is_closed === false);
  function select(topic?: RecordData) {
    if (saving.value) return;
    failure.value = '';
    sent.value = false;
    selected.value = topic;
  }
  async function check() {
    if (saving.value || thread.loading.value || !selected.value) return;
    await thread.refresh();
    if (!thread.error.value) failure.value = '';
  }
  async function submit() {
    const topic = selected.value;
    const snapshot = draft.snapshot();
    if (!current() || !topic || !canReply.value || saving.value || failure.value || !snapshot.text.trim()) return;
    saving.value = true;
    sent.value = false;
    try {
      await mutate('forum-comment', 'post', { theme_id: topic.id, comment: snapshot.text.trim() });
      draft.clearSubmitted(snapshot);
      if (!current()) return;
      sent.value = true;
      void topics.refresh();
      await thread.refresh();
    } catch (cause) {
      // The forum has no receipt lookup. Never replay a POST on a lost response.
      if (current()) failure.value = errorText(cause);
    } finally { saving.value = false; }
  }
  return { topics, selected, thread, select, canReply, draft, submit, saving, sent, failure, check };
}
