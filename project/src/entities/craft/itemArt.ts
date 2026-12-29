// Positions in the four transparent 4×4 sheets. Only catalog codes select artwork.
const sheets = {
  materials: [
    'classic-log', 'classic-stone', 'classic-clay', 'classic-sand',
    'classic-ore', 'classic-coal', 'classic-fibre', 'classic-hide',
    'classic-herb', 'classic-water', 'classic-plank', 'classic-stick',
    'classic-rope', 'classic-bed', 'classic-campfire', 'classic-hammer',
  ],
  workshop: [
    'classic-bench', 'classic-brick', 'classic-furnace', 'classic-ingot',
    'classic-anvil', 'classic-alchemy', 'classic-nails', 'classic-saw',
    'classic-axe', 'classic-pickaxe', 'classic-chest', 'classic-chair',
    'classic-table', 'classic-ladder', 'classic-door', 'classic-cloth',
  ],
  goods: [
    'classic-leather', 'classic-bag', 'classic-boots', 'classic-helmet',
    'classic-sword', 'classic-shield', 'classic-glass', 'classic-bottle',
    'classic-extract', 'classic-potion', 'classic-ink', 'classic-paper',
    'classic-manual', 'classic-lantern', 'classic-space-elixir', 'world-magic-herb',
  ],
  supplies: [
    'world-explorer-elixir', 'world-carrot-seed', 'world-carrot', 'world-shovel',
    'world-builder-elixir', 'world-starter-shelter', 'world-stone-pickaxe', 'world-cooked-carrot',
    'world-vegetable-broth', 'world-travel-ration',
  ],
};
export const itemArt = new Map(Object.entries(sheets).flatMap(([sheet, codes]) =>
  codes.map((code, index) => [code, {
    sheet,
    position: `${index % 4 * 100 / 3}% ${Math.floor(index / 4) * 100 / 3}%`,
  }] as const)));
