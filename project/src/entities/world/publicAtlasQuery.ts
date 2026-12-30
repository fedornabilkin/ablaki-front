import type { LocationQuery } from 'vue-router';

// A new destination must not inherit another map's focus or arbitrary URL fields.
export function publicAtlasQuery(id: number | null, source: LocationQuery, camera?: string): Record<string, string> {
  const query: Record<string, string> = id === null ? {} : { atlas: String(id) };
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) query[key] = value;
  }
  if (camera) query.camera = camera;
  return query;
}

// These keys are local to a mounted spectator. Neither an HTTP request nor a
// copied link contains a private node ID. No cards are retained here.
export class ExteriorAddresses {
  private readonly keys = new Map<string, number>();
  private readonly yards = new Map<number, { parent: number; point: string }>();

  key(parent: number, x: number, y: number, yard = false) {
    const point = x + ',' + y;
    const address = [parent, point, yard].join('/');
    const known = this.keys.get(address);
    if (known !== undefined) return known;
    const key = -1 - this.keys.size;
    this.keys.set(address, key);
    if (yard) this.yards.set(key, { parent, point });
    return key;
  }

  yard(id: number) { return this.yards.get(id); }

  from(query: LocationQuery) {
    if (query.atlas === undefined) return undefined;
    if (typeof query.atlas !== 'string' || !/^[1-9]\d*$/.test(query.atlas)) return NaN;
    const parent = Number(query.atlas);
    if (typeof query.yard !== 'string' || !/^-?\d{1,9},-?\d{1,9}$/.test(query.yard)) return parent;
    const [x, y] = query.yard.split(',').map(Number);
    return Number.isSafeInteger(parent) ? this.key(parent, x, y, true) : NaN;
  }

  query(id: number, source: LocationQuery, camera?: string) {
    const yard = this.yard(id);
    const query = publicAtlasQuery(yard?.parent ?? id, source, camera);
    if (yard) query.yard = yard.point;
    return query;
  }
}
