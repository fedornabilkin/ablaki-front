/** Local screen-plane offset from the centre of an authorised map, in scene units. */
export interface AtlasCamera { x: number; y: number; zoom: number }

export function decodeCamera(value: unknown): AtlasCamera | undefined {
  if (typeof value !== 'string' || value.length > 56 || !/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,\d+(?:\.\d+)?$/.test(value)) return;
  const [x, y, zoom] = value.split(',').map(Number);
  if (Math.max(Math.abs(x), Math.abs(y)) > 1_000_000 || zoom < .05 || zoom > 25) return;
  return { x, y, zoom };
}

export function encodeCamera({ x, y, zoom }: AtlasCamera) {
  const value = [Number(x.toFixed(2)), Number(y.toFixed(2)), Number(zoom.toFixed(5))].join(',');
  return decodeCamera(value) && value;
}
