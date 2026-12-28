import { edgeShift, landscapeCell, type LandCell } from '@/entities/world/landscape';
import { plotCenter, rowHeight, spacing, type PlotGrid, type View } from '@/entities/world/mapScene';
import type { BoardProps } from './WorldMapBoard.vue';
import ground from '@/assets/world/terrain/biomes.webp';
import realms from '@/assets/world/objects/realms.webp';
import woods from '@/assets/world/decoration/woodland.webp';

type Surface = CanvasRenderingContext2D;
function surface(size: number) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = size;
  return tile.getContext('2d')!;
}
const side = 96;
function texture(image: HTMLImageElement, index: number) {
  // A mirrored repeat meets its neighbour on every side, with a small inset to exclude sheet gutters.
  const g = surface(side);
  const x = Math.floor(index % 3 * image.width / 3), y = Math.floor(index / 3) * image.height / 3;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    g.setTransform(sx, 0, 0, sy, side / 2, side / 2);
    g.drawImage(image, x + 5, y + 5, image.width / 3 - 10, image.height / 3 - 10, 0, 0, side / 2, side / 2);
  }
  return g.getImageData(0, 0, side, side).data;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function fade(v: number) {
  const t = Math.min(1, Math.max(0, .5 + v * 2.45));
  return t * t * (3 - 2 * t);
}
function transition(a: number, b: number) {
  if (a === b) return -1;
  if (a === 3 || b === 3) return 8;
  if (a === 1 || b === 1) return 6;
  if (a === 2 || b === 2 || a === 5 || b === 5) return 7;
  return -1;
}

// Render between four cell centres instead of stamping a hard-edged square per cell.
// Edge weights, texture coordinates and noise agree on the adjoining patch.
function painter(image: HTMLImageElement) {
  const textures = Array.from({ length: 9 }, (_, i) => texture(image, i));
  const cache = new Map<string, HTMLCanvasElement>();
  const wave = Array.from({ length: side }, (_, i) => .048 * Math.sin(i * 4 * Math.PI / (side - 1))
    + .024 * Math.sin(i * 10 * Math.PI / (side - 1)) + .01 * Math.sin(i * 22 * Math.PI / (side - 1)));
  function patch(a: LandCell, b: LandCell, c: LandCell, d: LandCell) {
    const top = edgeShift(a, b), bottom = edgeShift(c, d), left = edgeShift(a, c), right = edgeShift(b, d);
    const key = [a.material,b.material,c.material,d.material,a.light,b.light,c.light,d.light,top,bottom,left,right].join('/');
    const cached = cache.get(key);
    if (cached) return cached;
    const g = surface(side), out = g.createImageData(side, side);
    const A = textures[a.material], B = textures[b.material], C = textures[c.material], D = textures[d.material];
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
      for (let k = pos; k < pos + 3; k++) {
        const color = mix(mix(A[k], B[k], x), mix(C[k], D[k], x), y);
        const value = inside * color + (north && textures[ab][k] * north) + (south && textures[cd][k] * south)
          + (west && textures[ac][k] * west) + (east && textures[bd][k] * east);
        out.data[k] = value * light + (1 - light) * (k === pos + 2 ? 26 : 9);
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

async function assets() {
  const [tile, sky, plants] = await Promise.all([ground, realms, woods].map(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  }));
  return { patch: painter(tile), sky, plants };
}
let ready: ReturnType<typeof assets> | undefined;
export const loadLandscape = () => ready ??= assets().catch(error => { ready = undefined; throw error; });

function detail(g: Surface, sheet: HTMLImageElement, index: number, x: number, y: number, width: number, height: number) {
  const step = sheet.width / 4;
  g.drawImage(sheet, index % 4 * step + 3, Math.floor(index / 4) * step + 3, step - 6, step - 6,
    x - width / 2, y - height / 2, width, height);
}

export function paintLandscape(canvas: HTMLCanvasElement, images: Awaited<ReturnType<typeof assets>>,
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
  const cells = new Map<string, LandCell>();
  function cell(x: number, y: number) {
    const key = x + ':' + y;
    let land = cells.get(key);
    if (!land) {
      const point = { x, y };
      land = landscapeCell(grid, board.tiles, board.node, point, depth, !!board.equipment(point) || board.occupied(point));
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
      const patch = images.patch(a, cell(x+1,y), cell(x,y+1), cell(x+1,y+1));
      const bleed = Math.min(.09, .7 / (rowHeight * ratio));
      g.drawImage(patch, x - bleed, y - bleed, 1 + 2 * bleed, 1 + 2 * bleed);
      if (x >= bounds.x && y >= bounds.y && !a.occupied) visible.push({ a, x: col * spacing, y: r * rowHeight });
    }
  }
  g.setTransform(sx, 0, 0, sy, sx * ox, sy * oy);
  for (const { a, x, y } of visible) {
    const n = a.seed;
    const dx = (n % 51) - 25, dy = (n >>> 12) % 25 - 12;
    const flip = !!(n & 128);
    if (a.veil !== undefined) {
      g.save();
      g.translate(x + dx, y + dy);
      if (flip) g.scale(-1, 1);
      g.globalAlpha = (a.veil === 8 ? .22 : a.veil === 9 ? .61 : .5) + (n >>> 9) % 16 / 100;
      detail(g, images.sky, a.veil, 0, -10, 171 + n % 88, 104 + (n >>> 5) % 70);
      if (a.veil !== 8) {
        g.globalAlpha = a.veil === 11 ? .77 : .39;
        detail(g, images.sky, 10, -dx, 25 - dy, 232 + n % 95, 106 + n % 32);
      }
      g.restore();
      continue;
    }
    if (scale < .09 || a.material === 3) continue;
    g.globalAlpha = Math.sqrt(a.light);
    if (a.material === 4) {
      const size = 114 + n % 60;
      if (n % 3) detail(g, images.sky, 15, x + dx, y + dy - 20, size, size * .87);
      else detail(g, images.plants, flip ? 12 : 13, x + dx, y + dy - 32, size * .75, size * .85);
      detail(g, images.plants, 4 + n % 7, x - dx - 23, y + 11, 36, 36);
    } else {
      const size = a.material === 1 ? 32 + n % 55 : a.material === 0 ? 35 + n % 28 : 19 + n % 18;
      const index = a.material === 1 || a.material === 2 || a.material === 5 ? n % 4 : 4 + n % 8;
      detail(g, images.plants, index, x + dx, y + dy, size, size);
      if (a.material === 0 && n % 3 === 0) detail(g, images.plants, 12 + n % 4, x - 43, y - 27, 85, 90);
      if (n % 3) detail(g, images.plants, a.material === 1 ? 7 : 8 + n % 4, x - dx * 1.5, y - dy, 28, 28);
    }
  }
}
