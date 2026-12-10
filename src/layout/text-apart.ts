import type { Layout, LayoutEdge, LayoutNode, Point } from '../types.ts';
import type { Beside } from './text-intact.ts';
import { cellOf } from './text-tidy.ts';

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

type Axis = 'x' | 'y';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The line `e` with its end `i` (0 or the last point) moved `by` cells along the side of its box, where the line turns
 * at once and runs along that side: the end stays within the side, clear of the corners, and the stretch keeps a cell
 * of its length. Nothing when the end cannot move so.
 */
function slid(e: LayoutEdge, i: number, by: number, across: Axis, nodes: Map<string, LayoutNode>): LayoutEdge | undefined {
  const along: Axis = across === 'x' ? 'y' : 'x';
  const [size, length] = across === 'x' ? (['w', 'h'] as const) : (['h', 'w'] as const);
  const n = nodes.get(i === 0 ? e.from : e.to);
  const p = e.points[i] as Point;
  const next = i === 0 ? 1 : i - 1;
  if (n === undefined || !(near(p[along], n[along]) || near(p[along], n[along] + n[length]))) return undefined;
  const cells = e.points.map((_, j) => cellOf(e, nodes, j));
  const at = (j: number, axis: Axis): number => (cells[j] as [number, number])[axis === 'x' ? 0 : 1];
  if (at(next, along) !== at(i, along)) return undefined;
  const to = at(i, across) + by;
  if (to < Math.round(n[across]) + 1 || to > Math.round(n[across]) + Math.round(n[size]) - 2) return undefined;
  const [was, now] = [at(next, across) - at(i, across), at(next, across) - to];
  if (was === 0 || now === 0 || Math.sign(was) !== Math.sign(now)) return undefined;
  const shift = <T extends { x: number; y: number }>(t: T): T => ({ ...t, [across]: t[across] + by });
  return {
    ...e,
    points: e.points.map((q, j) => (j === i ? shift(q) : q)),
    ...(e.startLabel !== undefined && i === 0 ? { startLabel: shift(e.startLabel) } : {}),
    ...(e.endLabel !== undefined && i !== 0 ? { endLabel: shift(e.endLabel) } : {}),
  };
}

/**
 * The line `e` with its stretch from point `k` to the next moved `by` cells across: along `x` for an upright stretch,
 * along `y` for a level one. An end of the stretch on a box stays on the side it is on, clear of the corners, and the
 * stretches before and after keep a cell of their length and their direction. Nothing when the stretch cannot move so.
 */
function moved(e: LayoutEdge, k: number, by: number, across: Axis, nodes: Map<string, LayoutNode>): LayoutEdge | undefined {
  const along: Axis = across === 'x' ? 'y' : 'x';
  const [size, length] = across === 'x' ? (['w', 'h'] as const) : (['h', 'w'] as const);
  const last = e.points.length - 1;
  const cells = e.points.map((_, i) => cellOf(e, nodes, i));
  const at = (i: number, axis: Axis): number => (cells[i] as [number, number])[axis === 'x' ? 0 : 1];
  for (const [i, id, beyond] of [[k, e.from, k - 1], [k + 1, e.to, k + 2]] as const) {
    const p = e.points[i] as Point;
    if (i === 0 || i === last) {
      // On the side the stretch runs out of, and still within it after the move.
      const n = nodes.get(id);
      if (n === undefined || !(near(p[along], n[along]) || near(p[along], n[along] + n[length]))) return undefined;
      const to = at(i, across) + by;
      if (to < Math.round(n[across]) + 1 || to > Math.round(n[across]) + Math.round(n[size]) - 2) return undefined;
      continue;
    }
    // The stretch beyond runs across, and is left a cell long the way it ran.
    if (at(beyond, along) !== at(i, along)) return undefined;
    const [was, now] = [at(i, across) - at(beyond, across), at(i, across) + by - at(beyond, across)];
    if (was === 0 || now === 0 || Math.sign(was) !== Math.sign(now)) return undefined;
  }
  const points = e.points.map((p, i) => (i === k || i === k + 1 ? { ...p, [across]: p[across] + by } : p));
  // A label beside the stretch moves with it, and so does the text at an end that moves.
  const [from, to] = [Math.min(at(k, along), at(k + 1, along)), Math.max(at(k, along), at(k + 1, along))];
  // A label stands beside the stretch when it is within its length and not on the stretch before or after.
  const on = (t: Rect, i: number, beyond: number): boolean => {
    if (beyond < 0 || beyond > last) return false;
    const [lo, hi] = [Math.min(at(i, across), at(beyond, across)), Math.max(at(i, across), at(beyond, across))];
    return Math.round(t[along]) <= at(i, along) && at(i, along) <= Math.round(t[along]) + Math.round(t[length]) - 1 && Math.round(t[across]) <= hi && Math.round(t[across]) + Math.round(t[size]) - 1 >= lo;
  };
  const beside = (t: Rect): boolean => Math.round(t[along]) >= from && Math.round(t[along]) + Math.round(t[length]) - 1 <= to && !on(t, k, k - 1) && !on(t, k + 1, k + 2);
  const shift = <T extends { x: number; y: number }>(t: T): T => ({ ...t, [across]: t[across] + by });
  return {
    ...e,
    points,
    ...(e.label !== undefined && beside(e.label) ? { label: shift(e.label) } : {}),
    ...(e.startLabel !== undefined && k === 0 ? { startLabel: shift(e.startLabel) } : {}),
    ...(e.endLabel !== undefined && k + 1 === last ? { endLabel: shift(e.endLabel) } : {}),
  };
}

/**
 * The drawings in which one stretch of a line that stands at `spot` has moved a cell away from what it stands beside:
 * the stretch in the upper or left cell of the two moves up or left, the one in the other cell down or right, and so
 * does an end of a line that turns at once. A line that shares its port or its trunk with another stays, and nothing
 * moves onto a cell another line turns or ends in, or runs the same way in.
 */
export function movedAside(l: Layout, spot: Beside): Layout[] {
  const nodes = new Map(l.nodes.map((n) => [n.id, n] as const));
  const across: Axis = spot.level ? 'y' : 'x';
  const out: Layout[] = [];
  // By line: every cell it is drawn in (`all`), and the cells a stretch that runs the way the stretch at the spot does may
  // not come to lie on (`along`): those of its stretches that run that way, their corners included, and its two ends,
  // whichever way it runs on from them. A line that turns right at its box has its end on a stretch across.
  const lines = l.edges.map((e) => {
    const [all, along] = [new Set<string>(), new Set<string>()];
    if (e.invisible === true || e.points.length < 2) return { all, along };
    const corners = e.points.map((_, i) => cellOf(e, nodes, i));
    for (let k = 0; k + 1 < corners.length; k++) {
      const [a, b] = [corners[k] as [number, number], corners[k + 1] as [number, number]];
      if (a[0] !== b[0] && a[1] !== b[1]) continue;
      const same = spot.level ? a[1] === b[1] : a[0] === b[0];
      for (let x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++) {
        for (let y = Math.min(a[1], b[1]); y <= Math.max(a[1], b[1]); y++) {
          all.add(`${x},${y}`);
          if (same) along.add(`${x},${y}`);
        }
      }
    }
    for (const c of [corners[0], corners[corners.length - 1]]) {
      all.add(`${c?.[0]},${c?.[1]}`);
      along.add(`${c?.[0]},${c?.[1]}`);
    }
    return { all, along };
  });
  // Whether the stretch of line `index` may lie in the cells `lo` to `hi` of the row or column `to`: on no cell another
  // line runs the same way in, turns in or ends in, and with neither of its own ends on a cell of another line at all.
  const free = (index: number, to: number, lo: number, hi: number): boolean =>
    lines.every((other, i) => {
      if (i === index) return true;
      for (let n = lo; n <= hi; n++) {
        const c = spot.level ? `${n},${to}` : `${to},${n}`;
        if (other.along.has(c) || ((n === lo || n === hi) && other.all.has(c))) return false;
      }
      return true;
    });
  for (const [cell, by] of [[[spot.x, spot.y], -1], [spot.level ? [spot.x, spot.y + 1] : [spot.x + 1, spot.y], 1]] as const) {
    l.edges.forEach((e, index) => {
      if (e.invisible === true || e.points.length < 2 || e.sharedPort !== undefined || e.trunk !== undefined) return;
      const cells = e.points.map((_, i) => cellOf(e, nodes, i));
      for (let k = 0; k + 1 < cells.length; k++) {
        const [a, b] = [cells[k] as [number, number], cells[k + 1] as [number, number]];
        const [fixed, lo, hi, here, on] = spot.level ? [a[1] === b[1], Math.min(a[0], b[0]), Math.max(a[0], b[0]), cell[0], a[1] === cell[1]] : [a[0] === b[0], Math.min(a[1], b[1]), Math.max(a[1], b[1]), cell[1], a[0] === cell[0]];
        // A stretch of no length moves only where the line ends in it and turns at once.
        if (!fixed || !on || here < lo || here > hi || (lo === hi && k !== 0 && k + 1 !== cells.length - 1)) continue;
        // Not onto a cell of another line: the two would read as one.
        if (!free(index, (spot.level ? a[1] : a[0]) + by, lo, hi)) continue;
        const edge = moved(e, k, by, across, nodes);
        if (edge !== undefined) out.push({ ...l, edges: l.edges.map((other, i) => (i === index ? edge : other)) });
      }
      // An end in the cell, from which the line turns at once: the end moves along the side of its box.
      for (const i of [0, cells.length - 1]) {
        const c = cells[i] as [number, number];
        if (c[0] !== cell[0] || c[1] !== cell[1]) continue;
        const to = `${c[0] + (spot.level ? 0 : by)},${c[1] + (spot.level ? by : 0)}`;
        if (lines.some((other, j) => j !== index && other.all.has(to))) continue;
        const edge = slid(e, i, by, across, nodes);
        if (edge !== undefined) out.push({ ...l, edges: l.edges.map((other, j) => (j === index ? edge : other)) });
      }
    });
  }
  return out;
}
