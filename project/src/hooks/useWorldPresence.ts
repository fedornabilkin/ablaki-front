import { isAxiosError } from 'axios';
import { computed, onScopeDispose, ref, watch, type InjectionKey, type Ref } from 'vue';
import { loadPresence, parsePresence, visitNode, type CharacterLocation, type Destination } from '@/services/api/worldPresence';
import { worldError } from '@/services/api/world';
import { subscribeSocket } from '@/services/worldSocket';

type WorkBlockHandler = (resume: () => Promise<void>) => Promise<boolean>;

export function useWorldPresence(node: Ref<number | null>, session: Ref<number>, options: { readOnly?: boolean; enter?: boolean; onWorkBlocked?: WorkBlockHandler } = {}) {
  const enabled = ref(false), groundEnabled = ref(false), counts = ref<Record<number, number>>({}), current = ref<CharacterLocation | null>(null);
  const destination = ref<Destination | null>(null), serverTime = ref<number>(), busy = ref(false);
  const commandError = ref(''), readError = ref('');
  const error = computed(() => commandError.value || readError.value);
  let generation = 0, controller: AbortController | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let arrival: ReturnType<typeof setTimeout> | undefined, unsubscribe = () => {};
  let depart: () => Promise<void> = async () => {};
  watch([node, session], ([id]) => {
    const token = ++generation; controller?.abort(); clearTimeout(timer); clearTimeout(arrival); unsubscribe();
    controller = new AbortController(); const signal = controller.signal;
    counts.value = {}; current.value = null; enabled.value = false; groundEnabled.value = false; destination.value = null; serverTime.value = undefined; busy.value = false; commandError.value = ''; readError.value = '';
    depart = async () => {};
    if (!id) return;
    let entering = options.enter !== false, live = false, subscribed = false, sequence = 0;
    function apply(state: Awaited<ReturnType<typeof loadPresence>>) {
      if (token !== generation || (current.value && (state.current.revision < current.value.revision ||
        state.current.revision === current.value.revision && state.serverTime !== undefined && serverTime.value !== undefined && state.serverTime < serverTime.value))) return false;
      enabled.value = state.enabled; groundEnabled.value = state.groundEnabled; current.value = state.current; counts.value = state.counts;
      destination.value = state.destination ?? null; serverTime.value = state.serverTime;
      readError.value = '';
      clearTimeout(arrival);
      if (state.current.journey && state.serverTime !== undefined) {
        const delay = Math.min(2147483000, Math.max(1000, (state.current.journey.arrives_at - state.serverTime) * 1000));
        arrival = setTimeout(() => { void refresh(true); }, delay);
      }
      return true;
    }
    depart = async () => {
      if (options.readOnly || busy.value || !enabled.value || !current.value || !destination.value) return;
      busy.value = true; commandError.value = '';
      sequence++;
      try {
        const moved = await visitNode(id, current.value.revision, false, signal);
        if (token === generation && (!current.value || moved.revision >= current.value.revision)) current.value = moved;
      } catch (cause) {
        if (token !== generation) return;
        const blocked = isAxiosError(cause) && cause.response?.data?.code === 'WORK_IN_PROGRESS';
        const resume = async () => { if (token === generation) await depart(); };
        const shown = blocked && await options.onWorkBlocked?.(resume);
        if (!shown && token === generation) commandError.value = worldError(cause);
      }
      finally {
        if (token === generation) { busy.value = false; await refresh(true); }
      }
    };
    async function refresh(force = false) {
      if (token !== generation) return;
      clearTimeout(timer);
      if (busy.value || (!force && live && !current.value?.journey) || document.visibilityState === 'hidden') {
        timer = setTimeout(refresh, 30000); return;
      }
      const request = ++sequence;
      try {
        const state = await loadPresence(id!, signal);
        if (token !== generation || request !== sequence) return;
        if (!apply(state)) return;
        // Old API versions moved the player on navigation. Timed routes require an explicit departure.
        const legacyEntry = entering && !state.destination;
        entering = false;
        // The atlas follows presence while browsing. Even a heartbeat is a write.
        if (!options.readOnly && state.enabled && (legacyEntry || state.current.node_id === id || state.current.journey?.target_node_id === id)) {
          await visitNode(id!, state.current.revision, !legacyEntry, signal);
          if (token !== generation || request !== sequence) return;
          const fresh = await loadPresence(id!, signal);
          if (token === generation && request === sequence) apply(fresh);
        }
        if (token === generation && !subscribed) {
          subscribed = true;
          unsubscribe = subscribeSocket('presence', () => ({ node: id! }), raw => {
            if (token !== generation || busy.value) return;
            apply(parsePresence(raw)); live = true;
          }, revoked => {
            live = false;
            if (revoked) { counts.value = {}; current.value = null; enabled.value = false; groundEnabled.value = false; destination.value = null; clearTimeout(arrival); }
          });
        }
      } catch (cause) {
        if (token === generation && request === sequence && !signal.aborted) readError.value = worldError(cause);
      }
      finally { if (token === generation && request === sequence) { clearTimeout(timer); timer = setTimeout(refresh, 30000); } }
    }
    void refresh();
  }, { immediate: true });
  onScopeDispose(() => { generation++; unsubscribe(); controller?.abort(); clearTimeout(timer); clearTimeout(arrival); });
  return { enabled, groundEnabled, counts, current, destination, serverTime, busy, error, go: () => depart() };
}

export const worldTravelKey: InjectionKey<{
  node: Ref<number | null>;
  label: Ref<string>;
  presence: ReturnType<typeof useWorldPresence>;
  onWorkBlocked?: WorkBlockHandler;
}> = Symbol('worldTravel');
