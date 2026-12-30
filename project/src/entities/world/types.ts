export const nodeTypes = ['WORLD', 'COUNTRY', 'REGION', 'SETTLEMENT', 'BUILDING', 'ROOM', 'PLOT', 'BED', 'CHEST', 'PLACE'] as const;
export type NodeType = typeof nodeTypes[number];
export interface WorldReason { code: string; message?: string }
export interface WorldAction { code: string; allowed: boolean; reasons: WorldReason[] }
export interface MapBounds { x: number; y: number; width: number; height: number }
export interface WorldOwnership { id?: number | null; user?: { id: number; username: string; is_online: boolean } | null; owned_by_me: boolean; has_finances?: boolean }
export interface WorldNode {
  publicMap?: true;
  owner?: WorldOwnership;
  extensions?: string[];
  map?: MapBounds; treasury_enabled?: boolean; has_finances?: boolean; can_contain_nodes?: boolean;
  presence_count?: number; is_here?: boolean;
  id: number; type: NodeType; parent_id: number | null; root_id: number; code: string; name: string; label: string;
  status: string; visibility: 'public' | 'private'; revision: number; portable: boolean;
  coordinates: { x: number; y: number }; child_count: number;
  descendant_count: number; population_total: number; owned_by_me: boolean;
  footprint: { x: number; y: number }[] | null;
  repairMaterials?: { code: string; name: string; quantity: number }[];
  details: Record<string, string | number | boolean | null>; permissions: { manage: boolean; administer: boolean; storage: boolean }; actions: WorldAction[];
}
export interface WorldPage { items: WorldNode[]; total: number; pageSize: number; currentPage: number; pageCount: number }
export interface CellSurvey {
  included?: boolean;
  level: number;
  maps: { x: number; y: number; grid: string; offer?: { parts: string[]; remaining: string; known: number }; below: { index: number; grid: string }[] }[];
  blocked: { x: number; y: number; reason: string }[];
}
export interface MapExploration { survey?: CellSurvey; allowed: boolean; level: number; max_level_per_node: number; elixir_quantity: number; reason: string }
export interface PlacedWorldItem { map_art?: string; x: number; y: number; item_id?: number; lodging?: boolean; name?: string; icon?: string; description?: string; quantity?: number; characteristics?: { label: string; value: string }[]; inventory_id?: number | null; storage_id?: number | null }
export interface Terrain { version: 1; tiles: string; survey: [number, number, number][] }
export interface WorldMapData { attention?: import('./mapSignals').Attention[]; centre_node_id?: number | null; terrain?: Terrain; equipment_cells?: PlacedWorldItem[]; exploration?: MapExploration; pricing?: import('./mapSelection').MapPricing; bounds?: MapBounds; node_id: number; items: WorldNode[]; cells: { x: number; y: number; state: 'discovered' | 'open' }[]; can_expand: boolean }
export interface WorldCapabilities { schema_ready: boolean; contract_version: number; world_read: boolean; world_write: boolean; storage_v2: boolean; economy_tick: boolean }
export interface WorldNavigation { node: WorldNode; breadcrumbs: WorldNode[]; parent_id: number | null; siblings: WorldPage }
export interface WorldTreeNode extends WorldNode {
  map?: MapBounds & Partial<Omit<WorldMapData, 'items' | 'node_id' | 'bounds'>>;
  children: WorldTreeNode[]; children_loaded: boolean;
}
export interface CampLink { id: number; label: string; mine: boolean; npc: boolean }
export interface WorldScreen { camps?: CampLink[]; contract_version: number; server_time: number; capabilities: WorldCapabilities; navigation: WorldNavigation | null; map: WorldMapData | null; world: WorldTreeNode | null }
export interface WorldQuote { quote_id: string; expires_at: number; expected_revisions: Record<string, number>; terms: Record<string, unknown>; server_time: number }
export interface CraftResult { output: { name: string; quantity: number }; materials: { name: string; quantity: number }[]; price: string; experience: number }
export interface WorldCommandResult { packed?: { quantity: number; remaining: number }; operation_id: string; request_key: string; contract_version: number; server_time: number; changed_node_ids: number[]; changed_storage_ids?: number[]; node?: WorldNode; amount?: string; count?: number; wallet_after?: string; currency?: 'Cr'; building_id?: number; room_id?: number; project_id?: number; finish_at?: number; return_node_id?: number; craft_result?: CraftResult }
export interface WorldOnboarding { world_id: number; joined: boolean; starter_site_id: number | null; joined_at: number | null; grace_until: number | null; server_time: number; join_available: boolean }
export const nodeLabels: Record<NodeType, string> = { WORLD: 'Мир', COUNTRY: 'Страна', REGION: 'Регион', SETTLEMENT: 'Поселение', BUILDING: 'Постройка', ROOM: 'Помещение', PLOT: 'Участок', BED: 'Грядка', CHEST: 'Сундук', PLACE: 'Место' };
export const nodeIcons: Record<NodeType, string> = { WORLD: 'globe', COUNTRY: 'flag', REGION: 'map', SETTLEMENT: 'city', BUILDING: 'home', ROOM: 'door-open', PLOT: 'seedling', BED: 'leaf', CHEST: 'box', PLACE: 'cube' };

const mapIcons: Record<NodeType, string> = { WORLD: 'globe', COUNTRY: 'flag', REGION: 'mountain', SETTLEMENT: 'city', BUILDING: 'house', ROOM: 'house', PLOT: 'seedling', BED: 'seedling', CHEST: 'box', PLACE: 'cube' };
export function worldMapIcon(node: Pick<WorldNode, 'type' | 'extensions'> & Partial<Pick<WorldNode, 'details'>>): string {
  if (node.type === 'PLOT' && node.details?.plot_kind === 'square') return 'comments';
  return node.type === 'BUILDING' && node.extensions?.includes('market') ? 'store' : mapIcons[node.type];
}
