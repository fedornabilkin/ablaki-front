import type { LocationQuery } from 'vue-router';

// A new destination must not inherit another map's focus or arbitrary URL fields.
export function publicAtlasQuery(id: number, source: LocationQuery, camera?: string): Record<string, string> {
  const query: Record<string, string> = { atlas: String(id) };
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) query[key] = value;
  }
  if (camera) query.camera = camera;
  return query;
}
