import { describe, expect, it } from 'vitest';
import { encodeCamera, decodeCamera } from '../src/entities/world/atlasCamera';

describe('shareable atlas camera', () => {
  it('keeps a bounded relative position, independent of absolute world coordinates', () => {
    const camera = { x: -95.1132, y: 18.456, zoom: 1.3783792 };
    expect(decodeCamera(encodeCamera(camera))).toEqual({ x: -95.11, y: 18.46, zoom: 1.37838 });
    expect(decodeCamera(encodeCamera({ x: 1, y: 1, zoom: 50 }))?.zoom).toBe(50);
    expect(encodeCamera({ ...camera, zoom: Infinity })).toBeUndefined();
  });
  it.each([null, undefined, ['1,2,1'], 'NaN,0,1', '-1000001,0,1', '0,0,0', '0,0,51', '0,0,1,2', '0,1,1e9', '0,0,1#token'])
    ('ignores invalid query %j', value => { expect(decodeCamera(value)).toBeUndefined(); });
});
