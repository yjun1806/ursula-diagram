import { paintOf } from '../style/book.ts';
import type { Paint, Styles } from '../types.ts';

export interface TreeNode {
  label: string;
  /** One-based source line. */
  line: number;
  /** Set on leaves only; always greater than zero. */
  value?: number;
  children: TreeNode[];
  /** Name of the `:::class` written on the node. */
  cls?: string;
}

export interface Treemap {
  title?: string;
  accTitle?: string;
  roots: TreeNode[];
  /** `classDef` bodies by class name, kept as written. */
  classDefs: Record<string, string>;
  /** What the `classDef` lines ask of the nodes that carry a class, by the source line of the node. */
  styles?: Styles;
  /** Number format of the values (a d3-style specifier); `,` when none is given. */
  valueFormat: string;
  /** Margin around the drawing in pixels, when the settings give one. */
  diagramPadding?: number;
}

/** The name a style knows a node by: its source line, since two nodes can share a label. */
export const styleKey = (n: TreeNode): string => String(n.line);

export const isLeaf = (n: TreeNode): boolean => n.value !== undefined;

/** For every node with a fill, the key (see `styleKey`) of the node whose class gave it: its own, or a group above it. */
export function fillKeysOf(map: Treemap): Map<TreeNode, string> {
  const found = new Map<TreeNode, string>();
  const walk = (nodes: readonly TreeNode[], inherited: string | undefined): void => {
    for (const n of nodes) {
      const key = paintOf(map.styles, styleKey(n))?.fill === undefined ? inherited : styleKey(n);
      if (key !== undefined) found.set(n, key);
      walk(n.children, key);
    }
  };
  walk(map.roots, undefined);
  return found;
}

/**
 * The paint of every node a class reaches: a node takes the paint of its own class over the one of the group it
 * stands in, so a class on a group colours the tiles under it.
 */
export function paintsOf(map: Treemap): Map<TreeNode, Paint> {
  const found = new Map<TreeNode, Paint>();
  const walk = (nodes: readonly TreeNode[], inherited: Paint | undefined): void => {
    for (const n of nodes) {
      const own = paintOf(map.styles, styleKey(n));
      const paint = inherited === undefined ? own : { ...inherited, ...own };
      if (paint !== undefined) found.set(n, paint);
      walk(n.children, paint);
    }
  };
  walk(map.roots, undefined);
  return found;
}

/** Sum of the leaf values under (or at) a node. */
export function total(n: TreeNode): number {
  return n.value ?? n.children.reduce((sum, c) => sum + total(c), 0);
}
