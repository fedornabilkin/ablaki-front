import { createRequestKey } from '@/services/requestKey';
import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue';
import { isAxiosError } from 'axios';
import { command } from '@/services/api/simpleWorld';
import { travelRequiredNode, worldError } from '@/services/api/world';

interface Pending { path: string; body: Record<string, unknown>; key: string }
const allowed = /^(nodes\/[1-9]\d*\/(estate|ground-(drop|pick))|markets\/[1-9]\d*\/trade|start|builds|builds\/[1-9]\d*\/(start|heartbeat|stop|cancel|settings)|objects\/[1-9]\d*\/(rename|budget|starter-reserve|gather|repair|mining\/(start|heartbeat|stop|settings))|economy\/(food|buy-elixir|goals\/(claim|fund)))$/;
/** Keep the same payload and key until the server has confirmed the result. */
export function useSimpleWorldCommand(scope: Ref<string>, session: Ref<number>) {
  const busy = ref(false), error = ref(''), pending = shallowRef<Pending | null>(null);
  const localRevision = ref<number>();
  const travelNode = ref<number | null>(null);
  let epoch = 0, disposed = false;
  const storageKey = () => `ablaki.simple-world.${scope.value}`;
  function persist(value: Pending | null) {
    try { if (value) sessionStorage.setItem(storageKey(), JSON.stringify(value)); else sessionStorage.removeItem(storageKey()); } catch { /* Memory retry remains available. */ }
  }
  async function send(value: Pending) {
    if (busy.value || disposed) return;
    const token = epoch; busy.value = true; error.value = ''; travelNode.value = null; localRevision.value = undefined; pending.value = value; persist(value);
    try {
      const result = await command(value.path, value.body, value.key);
      if (disposed || token !== epoch) return;
      pending.value = null; persist(null); return result;
    } catch (cause) {
      if (disposed || token !== epoch) return;
      error.value = worldError(cause);
      travelNode.value = travelRequiredNode(cause);
      if (travelNode.value && isAxiosError(cause) && cause.response?.status === 409 &&
          cause.response.data?.code === 'TRAVEL_REQUIRED' && /^builds\/[1-9]\d*\/start$/.test(value.path)) {
        const revision = cause.response.data.details?.local_revision;
        if (Number.isSafeInteger(revision) && revision >= 0) localRevision.value = revision;
      }
      if (isAxiosError(cause) && cause.response && cause.response.status < 500 && ![408, 425, 429].includes(cause.response.status)) { pending.value = null; persist(null); }
    } finally { if (!disposed && token === epoch) busy.value = false; }
  }
  function submit(path: string, body: Record<string, unknown> = {}) {
    if (pending.value || !allowed.test(path)) return Promise.resolve(undefined);
    let key: string;
    try { key = createRequestKey(); }
    catch {
      error.value = 'Не удалось подготовить запрос. Обновите страницу и попробуйте ещё раз.';
      return Promise.resolve(undefined);
    }
    return send({ path, body: JSON.parse(JSON.stringify(body)), key });
  }
  function restore() {
    epoch++; busy.value = false; error.value = ''; travelNode.value = null; localRevision.value = undefined; pending.value = null;
    try {
      const raw = sessionStorage.getItem(storageKey()); if (!raw || raw.length > 8192) return;
      const value = JSON.parse(raw);
      if (typeof value.path === 'string' && allowed.test(value.path) && typeof value.key === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(value.key)
        && value.body && typeof value.body === 'object' && !Array.isArray(value.body)) pending.value = value;
    } catch { /* Ignore corrupt local data. The server validates restored input. */ }
  }
  watch([scope, session], restore, { immediate: true, flush: 'sync' });
  onScopeDispose(() => { disposed = true; epoch++; });
  return { busy, error, travelNode, localRevision, pending, submit, retry: () => pending.value ? send(pending.value) : Promise.resolve(undefined) };
}
