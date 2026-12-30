import type { WorldScreen } from '@/entities/world/types';

// One atlas and one auth revision. A click can adopt a running preload or skip the queue.
export function atlasScreens(fetch: (id: number) => Promise<WorldScreen>) {
  const pages = new Map<number, { page: WorldScreen | null; until: number }>();
  const pending = new Map<number, Promise<WorldScreen>>();
  const waiting = new Map<number, () => void>();
  let disposed = false;
  function stored(id: number) {
    const cached = pages.get(id);
    return cached && cached.until > Date.now() ? cached.page : undefined;
  }
  function cache(id: number, page: WorldScreen | null) {
    if (disposed) return;
    pages.delete(id);
    pages.set(id, { page, until: Date.now() + 15000 });
    if (pages.size > 12) pages.delete(pages.keys().next().value!);
  }
  function seed(page: WorldScreen) {
    const id = page.navigation?.node.id;
    if (id && page.map?.node_id === id && !pending.has(id)) cache(id, page);
  }
  function pump() {
    while (!disposed && pending.size < 2 && waiting.size) {
      const [id, start] = waiting.entries().next().value!;
      waiting.delete(id);
      start();
    }
  }
  function read(id: number): Promise<WorldScreen> {
    const cached = stored(id);
    if (cached) return Promise.resolve(cached);
    const active = pending.get(id);
    if (active) return active;
    function remember(page: WorldScreen | null) {
      if (pending.get(id) !== task || disposed) return;
      cache(id, page);
    }
    const task: Promise<WorldScreen> = fetch(id).then(page => {
      if (page.navigation?.node.id === id && page.map?.bounds) remember(page);
      return page;
    }, cause => {
      // Retain only a short-lived refusal. A direct read may recheck access immediately.
      if (cause?.response?.status === 403) remember(null);
      throw cause;
    }).finally(() => { if (pending.get(id) === task) pending.delete(id); pump(); });
    pending.set(id, task);
    const queued = waiting.get(id);
    waiting.delete(id);
    queued?.();
    return task;
  }
  function preload(id: number, done?: (page?: WorldScreen) => void) {
    if (disposed || (waiting.has(id) && !done)) return;
    if (!pending.has(id) && stored(id) === null) {
      if (done) queueMicrotask(() => done());
      return;
    }
    // Do not build a backlog of speculative reads while the pointer crosses markers.
    if (!done && pending.size >= 2 && waiting.size >= 4) return;
    const start = () => { void read(id).then(page => done?.(page), () => done?.()); };
    if (pending.has(id) || stored(id)) start();
    else {
      const previous = waiting.get(id);
      waiting.set(id, previous ? () => { previous(); start(); } : start);
      pump();
    }
  }
  function invalidate(id: number) {
    pages.delete(id);
    // A speculative read started before a command cannot populate the cache afterwards.
    pending.delete(id);
  }
  function discardQueue() { waiting.clear(); }
  function dispose() { disposed = true; discardQueue(); pages.clear(); }
  return { read, seed, preload, invalidate, discardQueue, dispose };
}
