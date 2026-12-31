import { onMounted, onScopeDispose } from 'vue';
import { groundSocketReady, subscribeSocket } from '@/services/worldSocket';
import type { GroundState } from '@/services/api/worldGround';

interface GroundPage {
  node(): number;
  after(): number;
  state(): GroundState | null;
  busy(): boolean;
  clear(): void;
  read(signal: AbortSignal, after: number): Promise<void>;
}

/** WS only invalidates a specific HTTP page. No commands, credentials or items in frames. */
export function useGroundUpdates(page: GroundPage) {
  type Timer = ReturnType<typeof setTimeout>;
  let timer: Timer, lease: Timer, pending: Timer;
  let request: AbortController | undefined, unwatch: (() => void) | undefined;
  let epoch = 0, revision = 0, dirty = false, waiting = false, disposed = false;
  const visible = () => !disposed && (typeof document === 'undefined' || !document.hidden);
  function guard() {
    const generation = epoch;
    return () => generation === epoch && !disposed;
  }
  function stop() {
    epoch++;
    unwatch?.(); unwatch = undefined;
    request?.abort(); request = undefined;
    clearTimeout(timer); clearTimeout(pending); clearTimeout(lease);
    revision = 0; dirty = waiting = false;
  }
  function schedule() {
    clearTimeout(timer);
    if (!visible() || typeof document === 'undefined') return;
    const state = page.state();
    // Reservations and the personal inventory on a dump have independent writers.
    if (revision && state && !state.dump) return;
    const empty = state && !state.dump && !state.items.length && !page.after();
    timer = setTimeout(() => { if (!request) void load(); }, empty ? 60000 : 15000);
  }
  function invalidate() {
    if (!visible() || dirty) return;
    dirty = true;
    pending = setTimeout(() => { if (!request && !page.busy()) void load(); }, 150);
  }
  async function load() {
    if (!visible()) return;
    clearTimeout(timer); clearTimeout(pending);
    waiting = dirty = false;
    if (page.busy()) { schedule(); return; }
    request?.abort();
    const controller = new AbortController();
    request = controller;
    try {
      await page.read(controller.signal, page.after());
    } finally {
      if (request === controller) {
        request = undefined;
        if (dirty) { clearTimeout(pending); dirty = false; invalidate(); }
        else schedule();
      }
    }
  }
  function start() {
    stop();
    if (!visible()) return;
    const current = guard();
    const node = page.node(), after = page.after();
    unwatch = subscribeSocket('ground', () => ({ node, after }), raw => {
      if (!current()) return;
      const next = (raw as { revision?: number } | null)?.revision;
      clearTimeout(lease);
      if (!next || !Number.isSafeInteger(next) || next < revision) {
        revision = 0; invalidate(); return;
      }
      // A minute-long lease revalidates idle readers. A silent socket cannot disable HTTP forever.
      lease = setTimeout(() => { revision = 0; invalidate(); }, 75000);
      if (next === revision) return;
      revision = next;
      if (waiting) void load();
      else invalidate(); // includes reconnect or a late acknowledgement after an HTTP read
    }, revoked => {
      if (!current()) return;
      clearTimeout(lease);
      revision = 0;
      if (revoked) {
        stop(); page.clear(); schedule();
      } else if (waiting) void load();
      else schedule();
    });
    // Avoid a blind interval between the opening snapshot and subscription.
    // Older gateways and offline clients still read immediately.
    if (groundSocketReady()) {
      waiting = true;
      timer = setTimeout(() => void load(), 250);
    } else void load();
  }
  onMounted(() => {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', start);
    start();
  });
  onScopeDispose(() => {
    disposed = true; stop();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', start);
  });
  return { start, guard };
}
