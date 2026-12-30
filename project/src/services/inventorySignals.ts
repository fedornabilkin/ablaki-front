// Send an invalidation only. Inventories, account IDs and credentials stay in their tab.
// BroadcastChannel excludes the sending endpoint, so share one endpoint within this tab.
let active: BroadcastChannel | undefined;
const readers = new Set<() => void>();
function channel() {
  try { if (typeof window !== 'undefined' && window.BroadcastChannel) return new window.BroadcastChannel('ablakin:inventory'); }
  catch { /* Disabled in some embedded browsers. Switches still check server revisions. */ }
}

export function announceInventoryChange() {
  const bus = active ?? channel();
  try { bus?.postMessage('changed'); } catch { /* Never turn a committed command into a retry. */ }
  finally { if (bus !== active) bus?.close(); }
}

export function observeInventoryChanges(refresh: () => void) {
  readers.add(refresh);
  active ??= channel();
  if (active) active.onmessage = event => {
    if (event.data === 'changed') for (const read of readers) read();
  };
  const resume = () => { if (document.visibilityState === 'visible') refresh(); };
  if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', resume);
  return () => {
    readers.delete(refresh);
    if (!readers.size) { active?.close(); active = undefined; }
    if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', resume);
  };
}
