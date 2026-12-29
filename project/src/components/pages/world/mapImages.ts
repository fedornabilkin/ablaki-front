import { onScopeDispose } from 'vue';

// Only called with local Vite imports. Their content hash is the cache key.
// Keep the browser HTTP cache in charge of storage, eviction and no-store.
export function useMapImages() {
  const sources = new Map<string, string | Promise<string>>();
  let disposed = false;
  onScopeDispose(() => {
    disposed = true;
    for (const src of sources.values()) {
      if (typeof src === 'string') URL.revokeObjectURL(src);
    }
    sources.clear();
  });

  async function read(path: string) {
    const response = await fetch(path, {
      cache: 'force-cache', mode: 'same-origin', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if (!response.ok || response.status !== 200) throw new Error('Missing map image');
    const data = await response.blob();
    if (data.type !== 'image/webp') throw new Error('Invalid map image');
    if (disposed) return '';
    const src = URL.createObjectURL(data);
    sources.set(path, src);
    return src;
  }

  return function source(path: string) {
    if (disposed) return '';
    if (!/^\/assets\/[a-z0-9-]+-[\w-]{8}\.webp$/.test(path)
      || typeof fetch !== 'function' || typeof URL.createObjectURL !== 'function') return path;
    const existing = sources.get(path);
    if (existing) return existing;
    // Both fading layers, canvas and SVG share one request per visible sheet.
    const pending = read(path).catch(() => {
      sources.delete(path);
      return disposed ? '' : path;
    });
    sources.set(path, pending);
    return pending;
  };
}
