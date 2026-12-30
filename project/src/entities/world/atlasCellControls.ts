import { campsite } from './campAtlas';
import { canPreviewBuilding, selectedFreeCell } from './placement';
import type { MapPoint } from './coordinates';
import type { WorldNode, WorldMapData } from './types';

export type Palette = 'object' | 'item';
interface Context {
  node?: WorldNode;
  map?: WorldMapData;
  point?: MapPoint;
  writable: boolean;
  storage: boolean;
  centre: boolean;
  virtual: boolean;
  selected: boolean;
  occupiedByNode: boolean;
  equipment: boolean;
  open: boolean;
}

// The surface may contain equipment while the survey beneath it remains accessible.
export function cellCapabilities(c: Context) {
  const { node, map, point } = c;
  const writable = !!(c.writable && node?.owned_by_me && node.status === 'active' && map?.node_id === node.id);
  const survey = !!(writable && map?.can_expand && map.exploration?.allowed);
  const showSurvey = survey && !!point && !c.selected && !c.occupiedByNode && (!c.equipment || c.open);
  const canBuild = !!(writable && node && (campsite(node) ? canPreviewBuilding(node)
    : node.can_contain_nodes !== false && node.actions?.some(a => a.code === 'build' && a.allowed)));
  const canPlace = !!(writable && node?.permissions?.storage && c.storage);
  const placement = writable && !c.selected && !c.centre && !c.virtual && !c.occupiedByNode && !c.equipment && point && map
    ? selectedFreeCell([point], map) : null;
  return { survey, showSurvey, canBuild, canPlace, placement };
}

type Tool = Palette | 'survey' | 'open' | 'zoom' | 'clear';
export interface CellControl {
  code: Tool;
  label: string;
  icon: string;
  expanded?: boolean;
  progress?: string;
  disabled?: boolean;
}

const palettes = {
  object: { label: 'Разместить объект', icon: 'house' },
  item: { label: 'Разместить предмет', icon: 'cube' },
} as const;

export function cellControls(options: ReturnType<typeof cellCapabilities>, state: {
  palette?: Palette; locked: boolean; openObject: boolean; zoom: boolean;
  survey?: { action?: { label: string; icon: string }; progress: string; busy: boolean; canEnter: boolean };
}): CellControl[] {
  const tools: CellControl[] = [];
  const survey = options.showSurvey ? state.survey : undefined;
  if (survey?.action) {
    tools.push({ code: 'survey', label: survey.action.label, icon: survey.action.icon, progress: survey.progress,
      disabled: state.locked || survey.busy });
  }
  if (options.placement) {
    for (const code of ['object', 'item'] as const) {
      if (code === 'object' ? options.canBuild : options.canPlace) {
        tools.push({ code, ...palettes[code], expanded: state.palette === code, disabled: state.locked });
      }
    }
  }
  if (state.openObject) tools.push({ code: 'open', label: 'Открыть карту объекта', icon: 'magnifying-glass-plus' });
  else if (state.zoom && survey?.canEnter) {
    tools.push({ code: 'zoom', label: 'Открыть карту участка', icon: 'magnifying-glass-plus', disabled: state.locked || survey.busy });
  }
  tools.push({ code: 'clear', label: 'Снять выбор', icon: 'times' });
  return tools;
}
