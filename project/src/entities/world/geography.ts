import type { WorldNode } from './types';

export interface Country {
  type: 'COUNTRY';
  code: string;
  name: string;
  parent_id: number;
  children_loaded: boolean;
  children: { type: 'REGION'; id: number }[];
}

export function countryLink(country: Country) {
  return `/world/atlas/${country.parent_id}/${country.code}`;
}

export function geographicPath(nodes: WorldNode[], current: boolean) {
  return nodes.flatMap((node, index) => {
    const link = { title: node.label, to: current && index === nodes.length - 1 ? undefined : `/world/nodes/${node.id}` };
    return node.country ? [{ title: node.country.name, to: countryLink(node.country) }, link] : [link];
  });
}
