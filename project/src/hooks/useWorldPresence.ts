import { isAxiosError } from 'axios';
import { computed, onScopeDispose, ref, watch, type InjectionKey, type Ref } from 'vue';
import { loadPresence, parsePresence, visitNode, type CharacterLocation, type Destination } from '@/services/api/worldPresence';
import { worldError } from '@/services/api/world';
import { subscribeSocket } from '@/services/worldSocket';

type WorkBlockHandler = (resume: () => Promise<void>) => Promise<boolean>;

export function useWorldPresence(node: Ref<number | null>, session: Ref<number>, options: { readOnly?: boolean; explicitOnly?: boolean; enter?: boolean; onWorkBlocked?: WorkBlockHandler } = {}) {
  const enabled = ref(false), groundEnabled = ref(false), counts = ref<Record<number, number>>({}), current = ref<CharacterLocation | null>(null);
  const destination = ref<Destination | null>(null), serverTime = ref<number>(), busy = ref(false);
  const commandError = ref(''), readError = ref('');
  const error = computed(() => commandError.value || readError.value);
  let generation = 0, controller: AbortController | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let arrival: ReturnType<typeof setTimeout> | undefined, unsubscribe = () => {};
  let depart: () => Promise<void> = async () => {};
  // The map may carry its own last pin across a camera jump. Never reuse
  // counters, permission checks or a destination from the previous anchor.
  const pendingPin = ref<CharacterLocation | null>(null);
  watch([node, session], ([id, revision], previous) => {
    const token = ++generation; controller?.abort(); clearTimeout(timer); clearTimeout(arrival); unsubscribe();
    controller = new AbortController(); const signal = controller.signal;
    pendingPin.value = (options.readOnly || options.explicitOnly) && id && previous?.[1] === revision
      ? (enabled.value ? current.value : pendingPin.value) : null;
    if (!pendingPin.value) serverTime.value = undefined;
    counts.value = {}; current.value = null; enabled.value = false; groundEnabled.value = false; destination.value = null; busy.value = false; commandError.value = ''; readError.value = '';
    depart = async () => {};
    if (!id) return;
    let entering = options.enter !== false, live = false, subscribed = false, sequence = 0;
    function revoke() {
      pendingPin.value = null; counts.value = {}; current.value = null;
      enabled.value = false; groundEnabled.value = false; destination.value = null;
      clearTimeout(arrival);
    }
    function apply(state: Awaited<ReturnType<typeof loadPresence>>) {
      const last = current.value ?? pendingPin.value;
      if (token !== generation || (state.enabled && last && (state.current.revision < last.revision ||
        state.current.revision === last.revision && state.serverTime !== undefined && serverTime.value !== undefined && state.serverTime < serverTime.value))) return false;
      pendingPin.value = null;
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
      const target = destination.value.blocked ? destination.value.via?.node_id : id;
      if (!target || (options.explicitOnly && (destination.value.node_id !== node.value || node.value !== id ||
        current.value.node_id === target || current.value.journey?.target_node_id === target))) return;
      busy.value = true; commandError.value = '';
      sequence++;
      try {
        const moved = await visitNode(target, current.value.revision, false, signal);
        if (token === generation && (!current.value || moved.revision >= current.value.revision)) current.value = moved;
      } catch (cause) {
        if (token !== generation) return;
        const blocked = isAxiosError(cause) && cause.response?.data?.code === 'WORK_IN_PROGRESS';
        const resume = async () => {
          if (token === generation && target === (destination.value?.blocked ? destination.value.via?.node_id : id)) await depart();
        };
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
        if (!options.readOnly && !options.explicitOnly && state.enabled && (legacyEntry || state.current.node_id === id || state.current.journey?.target_node_id === id)) {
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
            if (revoked && token === generation) {
              if (options.readOnly || options.explicitOnly) ++sequence; // Ignore in-flight HTTP from before revocation.
              revoke();
            }
          });
        }
      } catch (cause) {
        if (token === generation && request === sequence && !signal.aborted) {
          pendingPin.value = null;
          if ((options.readOnly || options.explicitOnly) && isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) revoke();
          readError.value = worldError(cause);
        }
      }
      finally { if (token === generation && request === sequence) { clearTimeout(timer); timer = setTimeout(refresh, 30000); } }
    }
    void refresh();
  }, { immediate: true });
  onScopeDispose(() => { generation++; unsubscribe(); controller?.abort(); clearTimeout(timer); clearTimeout(arrival); });
  return { enabled, groundEnabled, pendingPin, counts, current, destination, serverTime, busy, error, go: () => depart() };
}

export const worldTravelKey: InjectionKey<{
  node: Ref<number | null>;
  label: Ref<string>;
  presence: ReturnType<typeof useWorldPresence>;
  onWorkBlocked?: WorkBlockHandler;
}> = Symbol('worldTravel');
