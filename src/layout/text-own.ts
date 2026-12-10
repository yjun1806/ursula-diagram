import type { Ruler } from '../metrics.ts';
import { cellWidth } from '../metrics.ts';
import type { Layout, LayoutEdge, LayoutNode, Point } from '../types.ts';
import { withLegend } from './legend.ts';
import { renderTextLayout } from '../render/text.ts';
import { lineCell } from '../text/lines.ts';
import { cellsOf } from './text-read.ts';
import { endCells, heldColumns, startCells } from './text-tidy.ts';

const EPS = 1e-9;
/** The narrowest box: its two borders, a blank either side and one cell for a line to meet. */
const LEAST = 5;
/** Blank cells kept between two boxes side by side. */
const BOX_GAP = 3;

type Side = 'left' | 'right' | 'top' | 'bottom';

/** The side of its box an end of a line stands on, read the way the drawing reads it; undefined when it stands on none. */
function sideOf(p: Point, n: LayoutNode): Side | undefined {
  if (Math.abs(p.x - n.x) < EPS) return 'left';
  if (Math.abs(p.x - n.x - n.w) < EPS) return 'right';
  if (Math.abs(p.y - n.y) < EPS) return 'top';
  if (Math.abs(p.y - n.y - n.h) < EPS) return 'bottom';
  return undefined;
}

/** The cells the widest line of text of a box takes, as the drawing writes it. */
function textCells(n: LayoutNode): number {
  return Math.max(0, ...[n.shape === 'actor' ? `o ${n.title}` : n.title, ...n.lines].map(cellWidth));
}

/** Boxes that keep the width they have: dots and bars have a size of their own, and a box divided into compartments is measured by its rows. */
const keepsWidth = (n: LayoutNode): boolean =>
  n.shape === 'start-dot' || n.shape === 'end-dot' || n.shape === 'bar' || (n.compartments !== undefined && n.compartments.length > 0);

/**
 * Terminal drawings: every plain box as wide as its own text needs, with `pad` blank cells either side of it, instead
 * of as wide as the widest box. A box shrinks where it stands, around its middle column or from its right side; it
 * keeps every line that meets its top or bottom, and a line that meets its left or right side runs on to the new
 * side. The columns that frees are then taken out, so that the drawing is narrower wherever every box of a column
 * shrank. The boxes named in `fixed` are left alone. Gives back the same drawing when no box is wider than its text
 * needs.
 */
function sized(l: Layout, pad: number, fixed: ReadonlySet<string>): Layout {
  const byId = new Map(l.nodes.map((n) => [n.id, n] as const));
  const ends = new Map<string, Array<{ edge: number; index: number; side: Side }>>();
  const stuck = new Set<string>();
  l.edges.forEach((e, ei) => {
    if (e.invisible === true || e.points.length < 2) return;
    for (const [id, index] of [[e.from, 0], [e.to, e.points.length - 1]] as const) {
      const n = byId.get(id);
      const p = e.points[index];
      if (n === undefined || p === undefined) continue;
      const side = sideOf(p, n);
      if (side === undefined) stuck.add(id);
      else ends.set(id, [...(ends.get(id) ?? []), { edge: ei, index, side }]);
    }
  });
  const down = l.direction === 'TD' || l.direction === 'BT';
  // The columns of boxes, by their left side, in which a line meets a box from above or below.
  const upright = new Set([...ends].flatMap(([id, mine]) => (mine.some((m) => m.side === 'top' || m.side === 'bottom') ? [Math.round(byId.get(id)?.x ?? 0)] : [])));
  // What takes the place of the first and of the last point of a line whose box shrank away from it.
  const starts = new Map<number, Point[]>();
  const lasts = new Map<number, Point[]>();
  const pointOf = (m: { edge: number; index: number }): Point => (l.edges[m.edge] as LayoutEdge).points[m.index] as Point;
  const nodes = l.nodes.map((n): LayoutNode => {
    if (keepsWidth(n) || fixed.has(n.id) || stuck.has(n.id)) return n;
    const [x, w] = [Math.round(n.x), Math.round(n.w)];
    const text = textCells(n);
    const mine = ends.get(n.id) ?? [];
    const columns = mine.filter((m) => m.side === 'top' || m.side === 'bottom').map((m) => Math.floor(pointOf(m).x + EPS));
    const [lo, hi] = columns.length === 0 ? [undefined, undefined] : [Math.min(...columns), Math.max(...columns)];
    const want = Math.max(LEAST, text + 2 * pad + 2, lo === undefined || hi === undefined ? 0 : hi - lo + 3);
    if (want >= w) return n;
    // The box keeps its middle column, where a line alone on its top or bottom meets it (the left one of two middle
    // columns). Across the page the boxes of a column keep their left sides in line instead, unless a line meets one
    // of them from above or below.
    const middle = down || upright.has(x) ? x + Math.floor((w - 1) / 2) - Math.floor((want - 1) / 2) : x;
    const held = lo === undefined || hi === undefined ? middle : Math.max(hi + 2 - want, Math.min(lo - 1, middle));
    const at = Math.max(x, Math.min(x + w - want, held));
    for (const m of mine) {
      if (m.side !== 'left' && m.side !== 'right') continue;
      const line = (l.edges[m.edge] as LayoutEdge).points;
      const p = pointOf(m);
      const next = line[m.index === 0 ? 1 : m.index - 1];
      const end: Point = { x: m.side === 'left' ? at : at + want, y: p.y };
      if (Math.abs(end.x - p.x) < EPS) continue;
      // A line that runs level to the side runs on; one that turns at the side keeps its turn and runs on from it.
      // An end on the left side is drawn in the cell outside the box, and so is the turn it leaves.
      const level = next !== undefined && Math.abs(next.y - p.y) < EPS;
      const turn: Point[] = level ? [] : [{ x: m.side === 'left' ? p.x - 1 : p.x, y: p.y }];
      if (m.index === 0) starts.set(m.edge, [end, ...turn]);
      else lasts.set(m.edge, [...turn, end]);
    }
    return { ...n, x: at, w: want };
  });
  if (nodes.every((n, i) => n === l.nodes[i])) return l;
  const edges = l.edges.map((e, ei): LayoutEdge => {
    const [first, last] = [starts.get(ei), lasts.get(ei)];
    if (first === undefined && last === undefined) return e;
    return { ...e, points: [...(first ?? e.points.slice(0, 1)), ...e.points.slice(1, -1), ...(last ?? e.points.slice(-1))] };
  });
  // The columns that stood under a box and that no box, label or bend holds now are taken out. Every line that met
  // the side of a box is then as long as it was, where all the columns its box gave up are gone.
  const shrunk: Layout = { ...l, nodes, edges };
  const held = [...heldColumns(l, nodes).kept];
  // Bands side by side stand in columns of their own: the name of each keeps its columns. A band across the drawing
  // has its name on its rule, which holds no column: the band only gets shorter.
  const named = l.lanes.some((lane) => lane.label !== '');
  const columns = named && (l.direction === 'TD') !== (l.laneAxis === 'along');
  if (columns) for (const lane of l.lanes) if (lane.label !== '') for (let c = Math.max(0, Math.floor(lane.labelBox.x)); c < Math.min(held.length, Math.ceil(lane.labelBox.x + lane.labelBox.w)); c++) held[c] = true;
  const freed = new Set(l.nodes.flatMap((n, i) => (nodes[i] === n ? [] : Array.from({ length: Math.round(n.w) }, (_, k) => Math.round(n.x) + k))));
  // Bands side by side keep the gaps between them, where their rules stand.
  const banded = (c: number): boolean => !columns || l.lanes.some((lane) => c >= Math.floor(lane.x + EPS) && c < Math.floor(lane.x + lane.w + EPS));
  const leaving = new Set([...freed].filter((c) => c >= 0 && c < held.length && held[c] !== true && banded(c)));
  // A column that is blank in a row between two things there is their gap: of every such gap a blank stays, and three
  // between two boxes side by side, or as many as there were. The glyphs of the drawing say where the gaps are.
  const inBox = (x: number, y: number): boolean => nodes.some((n) => x >= Math.round(n.x) && x < Math.round(n.x + n.w) && y >= Math.round(n.y) && y < Math.round(n.y + n.h));
  if (leaving.size > 0) {
    // The name of a band across the drawing is written where its rule has room, whatever the columns: it is left out here.
    const drawn = columns || !named ? shrunk : { ...shrunk, lanes: shrunk.lanes.map((lane) => ({ ...lane, label: '' })) };
    cellsOf(renderTextLayout(drawn)).forEach((row, y) => {
      for (let a = 1; a < row.length; a++) {
        if (row[a] !== ' ' || row[a - 1] === ' ') continue;
        let b = a;
        while (b + 1 < row.length && row[b + 1] === ' ') b++;
        // The blanks after the last thing of a row are no gap.
        if (b + 1 >= row.length) break;
        const least = Math.min(b - a + 1, inBox(a - 1, y) && inBox(b + 1, y) ? BOX_GAP : 1);
        let left = 0;
        for (let c = a; c <= b; c++) if (!leaving.has(c)) left++;
        for (let c = b; c >= a && left < least; c--) if (leaving.delete(c)) left++;
        a = b + 1;
      }
    });
  }
  const gone = [...leaving].sort((p, q) => p - q);
  if (gone.length === 0) return relabelled(shrunk, l);
  const at = (v: number): number => v - gone.reduce((count, c) => count + (c < Math.floor(v + EPS) ? 1 : 0), 0);
  const text = <T extends { x: number }>(t: T): T => ({ ...t, x: at(t.x) });
  const span = <T extends { x: number; w: number }>(r: T): T => ({ ...r, x: at(r.x), w: at(r.x + r.w) - at(r.x) });
  const closed: Layout = {
    ...shrunk,
    width: Math.max(l.width - gone.length, ...(named && !columns ? l.lanes.map((lane) => (lane.label === '' ? 0 : Math.ceil(lane.labelBox.x) + cellWidth(lane.label))) : [])),
    nodes: nodes.map(text),
    lanes: l.lanes.map((lane) => (named && !columns ? { ...lane, w: Math.max(0, lane.w - gone.length) } : { ...span(lane), labelBox: text(lane.labelBox) })),
    edges: edges.map((e) => ({
      ...e,
      points: e.points.map(text),
      ...(e.label ? { label: text(e.label) } : {}),
      ...(e.startLabel ? { startLabel: text(e.startLabel) } : {}),
      ...(e.endLabel ? { endLabel: text(e.endLabel) } : {}),
    })),
  };
  return relabelled(closed, l);
}

/**
 * A label on a level stretch that is longer or shorter than it was in `before` is written in the middle of the
 * stretch again, a cell of line either side of it and of the marks at the ends, as `openTextLabels` writes it. It
 * stays where it is when another line runs through the cells it would move over.
 */
function relabelled(l: Layout, before: Layout): Layout {
  const nodes = new Map(l.nodes.map((n) => [n.id, n] as const));
  const old = new Map(before.nodes.map((n) => [n.id, n] as const));
  const corners = (e: LayoutEdge, among: ReadonlyMap<string, LayoutNode>): Array<[number, number]> => e.points.map((_, i) => lineCell(e, among, i));
  const crossed = (self: number, row: number, from: number, to: number): boolean =>
    l.edges.some((e, ei) => {
      if (ei === self || e.invisible === true) return false;
      const cells = corners(e, nodes);
      return cells.some(([x1, y1], i) => {
        const next = cells[i + 1];
        if (next === undefined) return false;
        const [x2, y2] = next;
        return Math.min(y1, y2) <= row && row <= Math.max(y1, y2) && Math.min(x1, x2) <= to && from <= Math.max(x1, x2);
      });
    });
  let changed = false;
  const edges = l.edges.map((e, ei): LayoutEdge => {
    const was = before.edges[ei];
    const label = e.label;
    if (label === undefined || e.invisible === true || was === undefined || was.points.length !== e.points.length || Math.round(label.h) !== 1) return e;
    const [cells, olds] = [corners(e, nodes), corners(was, old)];
    const [lx, lw, ly] = [Math.round(label.x), Math.round(label.w), Math.round(label.y)];
    for (let i = 0; i + 1 < cells.length; i++) {
      const [[x1, y1], [x2, y2]] = [cells[i] as [number, number], cells[i + 1] as [number, number]];
      const [a, b] = [Math.min(x1, x2), Math.max(x1, x2)];
      if (y1 !== y2 || x1 === x2 || ly !== y1 || lx + lw - 1 < a || lx > b) continue;
      const [[o1], [o2]] = [olds[i] as [number, number], olds[i + 1] as [number, number]];
      if (Math.abs(o2 - o1) === b - a) return e;
      const [tail, head] = [i === 0 ? startCells(e) : 0, i + 2 === cells.length ? endCells(e) : 0];
      const [low, high] = x2 > x1 ? [tail, head] : [head, tail];
      const room = b - a + 1 - (2 + low + high);
      const first = a + low + 1 + Math.floor((room - lw) / 2);
      if (room < lw || first === lx || crossed(ei, y1, Math.min(first, lx), Math.max(first, lx) + lw - 1)) return e;
      changed = true;
      return { ...e, label: { ...label, x: first } };
    }
    return e;
  });
  return changed ? { ...l, edges } : l;
}

/** `sized` for a drawing with its legend: the legend is set below the drawing again, where the drawing now starts. */
export function ownWidths(l: Layout, ruler: Ruler, pad: number, fixed: ReadonlySet<string> = new Set()): Layout {
  if (l.clusters !== undefined) return l;
  const { legend, ...rest } = l;
  if (legend === undefined) return sized(l, pad, fixed);
  const bare: Layout = { ...rest, width: legend.base.width, height: legend.base.height };
  const own = sized(bare, pad, fixed);
  return own === bare ? l : withLegend(own, ruler, Object.fromEntries(legend.items.map((item) => [item.style, item.caption])));
}
