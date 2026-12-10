import type { Graph, Layout, Paint } from '../types.ts';

const pair = (e: { from: string; to: string }): string => `${e.from}\u0000${e.to}`;

/**
 * `layout` with the styles of `graph`. A layout keeps the lines of a graph in their order, so the nth line between two
 * ends of the graph is the nth between those ends in the layout; a line the layout draws between other ends (a line to
 * a cluster that a terminal drawing leads to a box in it) keeps no style.
 */
export function withStyles(layout: Layout, graph: Graph): Layout {
  const styles = graph.styles;
  if (styles === undefined) return layout;
  const places = new Map<string, number[]>();
  layout.edges.forEach((e, i) => places.set(pair(e), [...(places.get(pair(e)) ?? []), i]));
  const seen = new Map<string, number>();
  const edges: Array<[number, Paint]> = [];
  graph.edges.forEach((e, i) => {
    const nth = seen.get(pair(e)) ?? 0;
    seen.set(pair(e), nth + 1);
    const at = places.get(pair(e))?.[nth];
    const paint = Object.hasOwn(styles.edges, i) ? styles.edges[i] : undefined;
    if (at !== undefined && paint !== undefined) edges.push([at, paint]);
  });
  return { ...layout, styles: { ...styles, edges: Object.fromEntries(edges) } };
}
