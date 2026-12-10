import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cellRuler, layout, renderText, renderTextLayout } from '../src/index.ts';
import type { Layout } from '../src/index.ts';
import { c4Graph } from '../src/c4/graph.ts';
import { parseC4 } from '../src/c4/parse.ts';
import { movedAside } from '../src/layout/text-apart.ts';
import type { Beside } from '../src/layout/text-intact.ts';
import { openColumnBefore, openRowBefore } from '../src/layout/text-room.ts';
import { parseUsecase } from '../src/usecase/parse.ts';
import { breaksOf } from './text-intact.ts';

const official = join(import.meta.dirname, '..', 'site', 'examples', 'official');
const read = (type: string, name: string): string => readFileSync(join(official, type, name), 'utf8');

/** Where an upright line, an arrowhead or the side of a box stands in the next cell of a row: what a reader sees as one. */
const UPRIGHT_PAIR = /[│┆▲▼△▽][│┆▲▼△▽]|[╮╯┐┘┤][│┆▲▼]|[│┆▲▼][╭╰┌└├]/;

/** What `breaksOf` finds side by side along a column, or a line along the side of a box: the kinds, and where. */
function beside(laid: Layout, lines: readonly string[]): string[] {
  const found: Beside[] = [];
  breaksOf(laid, lines, undefined, undefined, found);
  return found.filter((b) => !b.level || b.kind === 'box').map((b) => `${b.kind} at ${b.x},${b.y}`);
}

const box = (id: string, x: number, y: number, w = 7): Layout['nodes'][number] => ({ id, lane: '', rank: 0, span: 1, row: 0, x, y, w, h: 3, title: id, lines: [], shape: 'rect' });
const PAST_POINTS = [{ x: 5.5, y: 3 }, { x: 5.5, y: 4.5 }, { x: 7.5, y: 4.5 }, { x: 7.5, y: 9.5 }, { x: 5.5, y: 9.5 }, { x: 5.5, y: 12 }];
const drawing = (nodes: Layout['nodes'], edges: Layout['edges'], width = 24, height = 12): Layout => ({ width, height, direction: 'TD', laneAxis: 'across', lanes: [], nodes, edges, diagnostics: [] });

/** A line out of the box A that runs down the right side of the box B, in the cell beside it, and on into the box C. */
const PAST = drawing([box('A', 0, 0), box('B', 0, 5), box('C', 0, 12)], [{ from: 'A', to: 'C', style: 'normal', points: PAST_POINTS }], 24, 15);

describe('lines, arrowheads and sides of boxes side by side in a terminal drawing', () => {
  it.each(['01-c4-diagrams.mmd', '02-c4-system-context-diagram.mmd'])('keep a blank cell between the two arrowheads under one box of the C4 example %s at 80 columns', (name) => {
    const src = read('c4', name);
    const drawn = renderText(src, 80);
    const lines = 'lines' in drawn ? drawn.lines : [];
    expect(lines.join('\n')).toContain('▲ ▲');
    expect(lines.join('\n')).not.toMatch(/▲▲|▼▼/);
    const ruler = cellRuler();
    const laid = layout(c4Graph(parseC4(src), ruler), ruler, { clip: false, maxWidth: 80 });
    expect(beside(laid, renderTextLayout(laid, 80))).toEqual([]);
  });

  const usecases = readdirSync(join(official, 'usecase')).filter((f) => f.endsWith('.mmd') && read('usecase', f).trimStart().startsWith('usecase-beta'));
  it.each(usecases.flatMap((name) => [80, 100].map((width) => [name, width] as const)))('leave no upright line beside another or beside a box in the use case example %s at %i columns', (name, width) => {
    const laid = layout(parseUsecase(read('usecase', name)).graph, cellRuler(), { maxWidth: width, fold: true, legend: false });
    const lines = renderTextLayout(laid);
    expect(beside(laid, lines), lines.join('\n')).toEqual([]);
    expect(lines.find((line) => UPRIGHT_PAIR.test(line))).toBeUndefined();
  });

  it('draw the actor column of the use case example 05 with a blank cell between every line and box', () => {
    const drawn = renderText(read('usecase', '05-actor-variants.mmd'), 80);
    const lines = 'lines' in drawn ? drawn.lines : [];
    expect(lines.join('\n')).toContain('│o Missing icon fallback│ │');
    expect(lines.join('\n')).not.toContain('││');
  });

  it('count an upright line in the cell beside a box it does not end on, and beside a line that turns there', () => {
    // A line down the right side of a box three rows tall, which `hugging` does not count: the side is one cell long.
    const past = PAST;
    const lines = renderTextLayout(past);
    expect(lines.join('\n')).toContain('│  B  ││');
    expect(breaksOf(past, lines, []).hugging).toBe(0);
    expect(beside(past, lines)).toEqual(['upright at 6,5']);
    // Two lines out of neighbouring cells of one side, one of which turns at once.
    const turned = drawing([box('A', 0, 0), box('B', 0, 9), box('C', 12, 9)], [
      { from: 'A', to: 'B', style: 'normal', points: [{ x: 3.5, y: 3 }, { x: 3.5, y: 9 }] },
      { from: 'A', to: 'C', style: 'normal', points: [{ x: 4.5, y: 3 }, { x: 15.5, y: 3 }, { x: 15.5, y: 9 }] },
    ]);
    const rows = renderTextLayout(turned);
    expect(rows.join('\n')).toContain('│└');
    expect(breaksOf(turned, rows, []).adjacentLines).toBe(0);
    expect(beside(turned, rows)).toEqual(['upright at 3,3']);
  });

  it('put a blank column between a line and the box it passes, and a blank row between a line and the box it runs under', () => {
    const past = PAST;
    const wider = openColumnBefore(past, 7, 5, 7);
    expect(renderTextLayout(wider).join('\n')).toContain('│  B  │ │');
    expect(beside(wider, renderTextLayout(wider))).toEqual([]);
    // No column goes in through a box: the drawing comes back as it is.
    expect(openColumnBefore(past, 4, 0, 14)).toBe(past);
    // The line runs along the row over the box B: a row goes in between them, and the drawing is a row longer.
    const longer = openRowBefore(past, 5, 5, 7);
    expect(longer.height).toBe(past.height + 1);
    expect(renderTextLayout(longer).slice(4, 7)).toEqual(['     └─┐', '       │', '╭─────╮│']);
  });

  it('move one of two lines out of neighbouring cells of a side a cell along it, its ends staying on their boxes', () => {
    const laid = drawing([box('A', 0, 0), box('B', 0, 9), box('C', 12, 9)], [
      { from: 'A', to: 'B', style: 'normal', points: [{ x: 3.5, y: 3 }, { x: 3.5, y: 9 }] },
      { from: 'A', to: 'C', style: 'normal', points: [{ x: 4.5, y: 3 }, { x: 15.5, y: 3 }, { x: 15.5, y: 9 }] },
    ]);
    const moved = movedAside(laid, { x: 3, y: 3, level: false, kind: 'upright' });
    // The straight line a cell to the left, both its ends with it; or the end of the line that turns a cell to the right.
    expect(moved.map((l) => l.edges.map((e) => e.points.map((p) => p.x)))).toEqual([
      [[2.5, 2.5], [4.5, 15.5, 15.5]],
      [[3.5, 3.5], [5.5, 15.5, 15.5]],
    ]);
    for (const l of moved) {
      expect(beside(l, renderTextLayout(l))).toEqual([]);
      expect(breaksOf(l, renderTextLayout(l), []).brokenLines).toBe(0);
    }
  });

  it('move no end onto the corner of its box, and no stretch onto a cell another line runs in', () => {
    // The left line stands in the first cell of the side: only the right one can move.
    const corner = drawing([box('A', 0, 0), box('B', 0, 9), box('C', 12, 9)], [
      { from: 'A', to: 'B', style: 'normal', points: [{ x: 1.5, y: 3 }, { x: 1.5, y: 9 }] },
      { from: 'A', to: 'C', style: 'normal', points: [{ x: 2.5, y: 3 }, { x: 15.5, y: 3 }, { x: 15.5, y: 9 }] },
    ]);
    expect(movedAside(corner, { x: 1, y: 3, level: false, kind: 'upright' }).map((l) => l.edges.map((e) => e.points[0]?.x))).toEqual([[1.5, 3.5]]);
    // Three lines in three neighbouring cells: the middle one has nowhere to go.
    const three = drawing([box('A', 0, 0), box('B', 0, 9)], [
      { from: 'A', to: 'B', style: 'normal', points: [{ x: 2.5, y: 3 }, { x: 2.5, y: 9 }] },
      { from: 'A', to: 'B', style: 'normal', points: [{ x: 3.5, y: 3 }, { x: 3.5, y: 9 }] },
      { from: 'A', to: 'B', style: 'normal', points: [{ x: 4.5, y: 3 }, { x: 4.5, y: 9 }] },
    ]);
    expect(movedAside(three, { x: 2, y: 5, level: false, kind: 'line' }).map((l) => l.edges.map((e) => e.points[0]?.x))).toEqual([[1.5, 3.5, 4.5]]);
  });
});
