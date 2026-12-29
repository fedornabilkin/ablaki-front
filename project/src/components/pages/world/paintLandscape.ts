import { onScopeDispose, type InjectionKey } from 'vue';
import { edgeShift, foliage, inheritedGround, landscapeCell, landscapeLayer, type LandCell } from '@/entities/world/landscape';
import { plotCenter, rowHeight, spacing, type PlotGrid, type View } from '@/entities/world/mapScene';
import type { BoardProps } from './WorldMapBoard.vue';
import { useMapImages } from './mapImages';
import ground from '@/assets/world/terrain/biomes.webp';
import realms from '@/assets/world/objects/realms.webp';
import woods from '@/assets/world/decoration/forest-edge.webp';

type Surface = CanvasRenderingContext2D;
function surface(size: number) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = size;
  return tile.getContext('2d')!;
}
const side = 96;
const period = 4 * (side - 1);
// Cross-fade the last quarter into the beginning instead of reflecting each
// texture four times inside every diamond. Adjacent patches share an edge.
function texture(image: HTMLImageElement, index: number) {
  const overlap = 76, size = period + overlap;
  const g = surface(size);
  const x = index % 3 * image.width / 3, y = Math.floor(index / 3) * image.height / 3;
  g.drawImage(image, x + 7, y + 7, image.width / 3 - 14, image.height / 3 - 14, 0, 0, size, size);
  const source = g.getImageData(0, 0, size, size).data;
  const out = new Uint8ClampedArray(period * period * 4);
  for (let j = 0; j < period; j++) for (let i = 0; i < period; i++) {
    const u = Math.min(1, i / overlap), v = Math.min(1, j / overlap);
    const pixel = (j * period + i) * 4;
    for (let k = 0; k < 3; k++) {
      const row = (r: number) => mix(source[(r * size + (i < overlap ? i + period : i)) * 4 + k], source[(r * size + i) * 4 + k], u);
      out[pixel + k] = mix(row(j < overlap ? j + period : j), row(j), v);
    }
  }
  return out;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function fade(v: number) {
  const t = Math.min(1, Math.max(0, .5 + v * 2.45));
  return t * t * (3 - 2 * t);
}
function transition(a: number, b: number) {
  if (a === b) return -1;
  if (a === 3 || b === 3) return 8;
  if (![0,4].includes(a) && ![0,4].includes(b)) return -1;
  if (a === 1 || b === 1) return 6;
  if (a === 2 || b === 2 || a === 5 || b === 5) return 7;
  return -1;
}

// Within an object the ground is seen as gravel or fine grass. Both samples
// wrap at the patch boundary and always come from the same inherited biome.
function fineGround(source: Uint8ClampedArray, material: number) {
  if (material >= 6 || material === 3) return source;
  const pixels = new Uint8ClampedArray(source.length);
  const wrap = (n: number) => (n + period * 4) % period;
  const index = (x: number, y: number) => (wrap(y) * period + wrap(x)) * 4;
  const drift = Array.from({ length: period }, (_, i) => Math.round(32 * Math.sin(i * 2 * Math.PI / period)
    + 9 * Math.sin(i * 6 * Math.PI / period)));
  for (let y = 0; y < period; y++) for (let x = 0; x < period; x++) {
    const p = index(x, y);
    const a = index(3 * x + y + drift[y], 3 * y - x - drift[x]);
    const b = index(2 * x - y - drift[y], 2 * y + x + drift[x]);
    const grain = material === 1 ? .94 : .6;
    for (let k = 0; k < 3; k++) {
      const grit = mix(source[b+k], source[a+k], .7);
      pixels[p+k] = mix(source[p+k], grit, grain);
    }
  }
  return pixels;
}

// Render between four cell centres instead of stamping a hard-edged square per cell.
// Edge weights, texture coordinates and noise agree on the adjoining patch.
function painter(image: HTMLImageElement) {
  const textures = Array.from({ length: 9 }, (_, i) => texture(image, i));
  // Mature forest uses the meadow floor with a softer moss understory.
  const floor = textures[4];
  for (let k = 0; k < floor.length; k++) floor[k] = mix(textures[0][k], floor[k], .29);
  let interior: Uint8ClampedArray[] | undefined;
  const cache = new Map<string, HTMLCanvasElement>();
  const wave = Array.from({ length: side }, (_, i) => .048 * Math.sin(i * 4 * Math.PI / (side - 1))
    + .024 * Math.sin(i * 10 * Math.PI / (side - 1)) + .01 * Math.sin(i * 22 * Math.PI / (side - 1)));
  function patch(fine: boolean, px: number, py: number, a: LandCell, b: LandCell, c: LandCell, d: LandCell) {
    const top = edgeShift(a, b), bottom = edgeShift(c, d), left = edgeShift(a, c), right = edgeShift(b, d);
    const key = [fine, px, py, a.material, b.material, c.material, d.material, a.light, b.light, c.light, d.light, top, bottom, left, right].join('/');
    const cached = cache.get(key);
    if (cached) return cached;
    const g = surface(side), out = g.createImageData(side, side);
    const palette = fine ? (interior ??= textures.map(fineGround)) : textures;
    const A = palette[a.material], B = palette[b.material], C = palette[c.material], D = palette[d.material];
    const ab = transition(a.material,b.material), cd = transition(c.material,d.material);
    const ac = transition(a.material,c.material), bd = transition(b.material,d.material);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const u = i / (side - 1), v = j / (side - 1);
      const x = fade(u - .5 + wave[j] - mix(top, bottom, v));
      const y = fade(v - .5 + wave[i] - mix(left, right, u));
      const hx = fade((u - .5) * .65), hy = fade((v - .5) * .65);
      const light = mix(mix(a.light, b.light, hx), mix(c.light, d.light, hx), hy);
      const horizontal = x * (1 - x), vertical = y * (1 - y);
      // Feather each bank independently through a junction of up to four biomes.
      const north = ab < 0 ? 0 : horizontal * (1 - y) * 1.65;
      const south = cd < 0 ? 0 : horizontal * y * 1.65;
      const west = ac < 0 ? 0 : vertical * (1 - x) * 1.65;
      const east = bd < 0 ? 0 : vertical * x * 1.65;
      const inside = 1 - north - south - west - east;
      const pos = (j * side + i) * 4;
      const sample = (((j + (side - 1) * py) % period) * period + (i + (side - 1) * px) % period) * 4;
      for (let k = sample; k < sample + 3; k++) {
        const color = mix(mix(A[k], B[k], x), mix(C[k], D[k], x), y);
        const value = inside * color + (north && textures[ab][k] * north) + (south && textures[cd][k] * south)
          + (west && textures[ac][k] * west) + (east && textures[bd][k] * east);
        out.data[pos + k - sample] = value * light + (1 - light) * (k === sample + 2 ? 23 : 8);
      }
      out.data[pos + 3] = 255;
    }
    g.putImageData(out, 0, 0);
    if (cache.size >= 384) cache.delete(cache.keys().next().value!);
    cache.set(key, g.canvas);
    return g.canvas;
  }
  return patch;
}

function shared<T>(read: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  onScopeDispose(() => { pending = undefined; });
  return () => pending ??= read().catch(error => { pending = undefined; throw error; });
}

// One atlas owns the textures and patch cache. During a zoom both layers
// share the same work, but leaving the atlas releases the whole cache.
export function useLandscapeLoader() {
  const source = useMapImages();
  async function decode(path: string) {
    const img = new Image();
    const src = source(path);
    img.src = typeof src === 'string' ? src : await src;
    await img.decode();
    return img;
  }

  const patches = shared(() => decode(ground).then(painter));
  const veils = shared(() => decode(realms));
  const foliage = shared(() => decode(woods));
  const load = async (textures: ReturnType<typeof landscapeLayer>['textures']) => {
    const [patch, sky, plants] = await Promise.all([
      patches(),
      textures === 'sky' || textures === 'both' ? veils() : undefined,
      textures === 'plants' || textures === 'both' ? foliage() : undefined,
    ]);
    return { patch, sky, plants };
  };
  return Object.assign(load, { source });
}
type LandscapeLoader = ReturnType<typeof useLandscapeLoader>;
export const landscapeKey: InjectionKey<LandscapeLoader> = Symbol('atlas-landscape');

function detail(g: Surface, sheet: HTMLImageElement, index: number, x: number, y: number, width: number, height: number) {
  const step = sheet.width / 4;
  g.drawImage(sheet, index % 4 * step + 3, Math.floor(index / 4) * step + 3, step - 6, step - 6,
    x - width / 2, y - height / 2, width, height);
}

export function paintLandscape(canvas: HTMLCanvasElement, images: Awaited<ReturnType<LandscapeLoader>>,
  board: BoardProps, grid: PlotGrid, view: View, scale: number, depth?: number) {
  const g = canvas.getContext('2d');
  if (!g || !grid.bounds) return;
  const ratio = Math.min(scale * 1.35, 2450 / view.width, 1900 / view.height);
  canvas.width = Math.max(1, Math.ceil(view.width * ratio));
  canvas.height = Math.max(1, Math.ceil(view.height * ratio));
  const sx = canvas.width / view.width, sy = canvas.height / view.height;
  const origin = plotCenter(grid, { x: 0, y: 0 });
  const ox = origin.x - view.x, oy = origin.y - view.y;
  g.setTransform(sx * spacing, sy * rowHeight, sx * spacing, -sy * rowHeight, sx * ox, sy * oy);
  const bounds = grid.bounds;
  g.beginPath();
  g.rect(bounds.x - .5, bounds.y - .5, bounds.width, bounds.height);
  g.clip();
  const { gap } = landscapeLayer(board.tiles, depth, board.node);
  const treeDepth = depth ?? Math.max(0, (board.tiles?.[0]?.page.navigation?.breadcrumbs.length ?? 5) - 1);
  const inherit = inheritedGround(board.geography, treeDepth);
  const cells = new Map<string, LandCell>();
  function cell(x: number, y: number) {
    const key = x + ':' + y;
    let land = cells.get(key);
    if (!land) {
      const point = { x, y };
      land = landscapeCell(grid, board.tiles, board.node, point, gap, !!board.equipment(point) || board.occupied(point), inherit(point));
      cells.set(key, land);
    }
    return land;
  }
  const visible = [];
  const pad = 2;
  for (let r = Math.floor(-oy / rowHeight) - pad; r <= (view.height - oy) / rowHeight + pad; r++) {
    for (let col = Math.floor(-ox / spacing) - pad; col <= (view.width - ox) / spacing + pad; col++) {
      if ((col + r) % 2 !== 0) continue;
      const x = (col + r) / 2, y = (col - r) / 2;
      if (x < bounds.x - 1 || x >= bounds.x + bounds.width || y < bounds.y - 1 || y >= bounds.y + bounds.height) continue;
      const a = cell(x,y);
      const patch = images.patch(a.level >= 5, x & 3, y & 3, a, cell(x+1,y), cell(x,y+1), cell(x+1,y+1));
      const bleed = Math.min(.09, .7 / (rowHeight * ratio));
      g.drawImage(patch, x - bleed, y - bleed, 1 + 2 * bleed, 1 + 2 * bleed);
      if (x >= bounds.x && y >= bounds.y && !a.occupied) visible.push({ a, column: x, row: y, x: col * spacing, y: r * rowHeight });
    }
  }
  g.setTransform(sx, 0, 0, sy, sx * ox, sy * oy);
  const { sky, plants } = images;
  for (const { a, x, y, column, row } of visible) {
    const n = a.seed;
    const dx = (n % 51) - 25, dy = (n >>> 12) % 25 - 12;
    const flip = !!(n & 128);
    if (a.veil !== undefined) {
      if (!sky) continue;
      g.save();
      g.translate(x + dx, y + dy);
      if (flip) g.scale(-1, 1);
      g.globalAlpha = (a.veil === 8 ? .22 : a.veil === 9 ? .61 : .5) + (n >>> 9) % 16 / 100;
      detail(g, sky, a.veil, 0, -10, 171 + n % 88, 104 + (n >>> 5) % 70);
      if (a.veil !== 8) {
        g.globalAlpha = a.veil === 11 ? .77 : .39;
        detail(g, sky, 10, -dx, 25 - dy, 232 + n % 95, 106 + n % 32);
      }
      g.restore();
      continue;
    }
    if (!plants || scale < .09) continue;
    const mode = foliage(a, a.level);
    if (mode === 'none') continue;
    const lush = a.material === 0 || a.material === 4;
    const rock = a.material === 1, water = a.material === 3;
    const wild = mode === 'wild';
    g.globalAlpha = wild ? .91 : Math.sqrt(a.light);
    const plant = (index: number, X: number, Y: number, size: number, height = size) => {
      // Sheet rows have slightly different heights. Use the actual transparent gutters.
      const cuts = [0, 346, 618, 928, 1254];
      const row = Math.floor(index / 4);
      const w = plants.width / 4;
      if (flip) { g.save(); g.scale(-1, 1); X = -X; }
      g.drawImage(plants, index % 4 * w + 3, cuts[row] + 1, w - 6, cuts[row+1] - cuts[row] - 3,
        X - size / 2, Y - height * .74, size, height);
      if (flip) g.restore();
    };
    if (mode === 'small') {
      if (n % 4 === 0) continue;
      const choice = lush ? (n % 5 === 0 ? 15 : [4,6,7][n % 3]) : water ? 14 : rock ? 11 : n % 3 ? 11 : 12;
      plant(choice, x + dx, y + dy, 19 + n % 20);
      continue;
    }
    if (water) {
      if (n % 3 === 0) plant(14, x + dx, y + dy, wild ? 77 : 43);
      continue;
    }
    if (!wild) {
      const size = a.city ? 68 + n % 41 : 24 + n % 21;
      const choice = lush ? (a.city && a.material === 4 ? n % 3 : [4,6,7,15][n % 4])
        : rock ? (a.city ? 8 + n % 3 : 11) : n % 2 ? 12 : 11;
      plant(choice, x + dx, y + dy + 8, size);
      continue;
    }
    // Wild areas are composed back-to-front, with the low fringe in front of
    // the canopy. None of these props take pointer events or create world items.
    const size = 115 + n % 49;
    if (lush) {
      plant(4, x - dx - 26, y + 10, 112);
      plant(4 + (n >>> 6) % 4, x + 46, y + 28, 83);
      const tall = a.material === 4 || n % 4 !== 0;
      const edge = cell(column - 1, row).light > .7
        || cell(column, row + 1).light > .7;
      const h = edge ? 94 + n % 27 : size + 22;
      plant(tall ? n % 4 : 5, x + dx, y + dy + 25, h * .88, h);
      if (!edge && n % 3) plant((n >>> 4) % 3, x - 49, y + 34, 86, 108);
      plant(4 + (n >>> 9) % 4, x - dx + 13, y + 45, 54 + n % 29);
    } else {
      const boulder = rock ? 8 + n % 3 : [12, 13, 11, 12, 13][n % 5];
      const width = rock ? size : 64 + (n >>> 8) % 87;
      plant(boulder, x + dx, y + dy + 14, width, width * .82);
      plant(rock || n % 3 === 0 ? 11 : 12, x - dx - 34, y + dy + 23, 44 + n % 46);
    }
  }
}
