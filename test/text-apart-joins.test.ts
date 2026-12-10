import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cellRuler, parse, renderTextLayout } from '../src/index.ts';
import type { Layout } from '../src/index.ts';
import { drawText } from '../src/flowchart-frontend.ts';
import { layoutWith } from '../src/layout/index.ts';
import { movedAside } from '../src/layout/text-apart.ts';
import { E, lineCell, N, S, towardBox, traceCells, W } from '../src/text/lines.ts';

const fixture = (name: string): string => readFileSync(join(import.meta.dirname, 'fixtures-apart', name), 'utf8');

type Edge = Layout['edges'][number];

/** The cells a line is drawn in, with the ways it runs on from each. */
function cellsOf(l: Layout, e: Edge): Map<string, number> {
  const nodes = new Map(l.nodes.map((n) => [n.id, n] as const));
  const corners = e.points.map((_, i) => lineCell(e, nodes, i));
  const bits = new Map<string, number>();
  const add = (x: number, y: number, bit: number): void => {
    bits.set(`${x},${y}`, (bits.get(`${x},${y}`) ?? 0) | bit);
  };
  const [first, last] = [corners[0] as [number, number], corners[corners.length - 1] as [number, number]];
  add(first[0], first[1], towardBox(e, nodes, 0, e.from));
  traceCells(corners, add, 'walk');
  add(last[0], last[1], towardBox(e, nodes, e.points.length - 1, e.to));
  return bits;
}

/** Every cell two lines are both drawn in, but where one crosses the other straight: the two lines, and the cell. */
function sharedCells(l: Layout): Array<{ a: Edge; b: Edge; cell: string }> {
  const drawn = l.edges.filter((e) => e.invisible !== true && e.points.length >= 2);
  const cells = drawn.map((e) => cellsOf(l, e));
  const out: Array<{ a: Edge; b: Edge; cell: string }> = [];
  drawn.forEach((a, i) =>
    drawn.slice(i + 1).forEach((b, k) => {
      for (const [cell, mine] of cells[i] as Map<string, number>) {
        const theirs = (cells[i + 1 + k] as Map<string, number>).get(cell);
        if (theirs === undefined) continue;
        if ((mine === (E | W) && theirs === (N | S)) || (mine === (N | S) && theirs === (E | W))) continue;
        out.push({ a, b, cell });
      }
    }),
  );
  return out;
}

/** The cells in which the lines of a box leave or reach it. */
function endCells(l: Layout, id: string): string[] {
  const nodes = new Map(l.nodes.map((n) => [n.id, n] as const));
  return l.edges.flatMap((e) => [...(e.from === id ? [lineCell(e, nodes, 0).join(',')] : []), ...(e.to === id ? [lineCell(e, nodes, e.points.length - 1).join(',')] : [])]);
}

const named = (found: Array<{ a: Edge; b: Edge; cell: string }>): string[] => found.map((s) => `${s.a.from}->${s.a.to} (${s.a.style}) and ${s.b.from}->${s.b.to} (${s.b.style}) at ${s.cell}`);

/** A flowchart of six to fourteen boxes with lines of every style, made from a seed. */
function generate(seed: number): string {
  let s = seed;
  const rand = (n: number): number => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s % n;
  };
  const names = ['load', 'check the cart', 'pay', 'ship', 'retry', 'failed', 'send mail', 'a longer label with several words', 'queue', 'x'];
  const arrows = ['-->', '-->', '-.->', '==>', '---'];
  const count = 6 + rand(9);
  const lines = [`flowchart ${rand(2) === 0 ? 'TD' : 'LR'}`];
  for (let i = 0; i < count; i++) lines.push(`  N${i}["${names[rand(names.length)]}"]`);
  for (let i = 1; i < count; i++) {
    for (let d = 0; d < 1 + (rand(3) === 0 ? 1 : 0); d++) lines.push(`  N${rand(i)} ${arrows[rand(arrows.length)]}${rand(3) === 0 ? `|${names[rand(names.length)]}|` : ''} N${i}`);
  }
  if (rand(4) === 0) lines.push('  subgraph G [group]', '    N0', '    N1', '    N2', '  end');
  return lines.join('\n');
}

describe('lines taken apart in a terminal drawing', () => {
  it('leave a box each by a cell of its own, and never join a line of another style', () => {
    // Three lines leave the box N2, thick, plain and dotted: the dotted one turns level right under the box.
    const drawn = drawText(fixture('merged-port.mmd'), 80, {});
    const ends = endCells(drawn.layout, 'N2');
    expect(ends).toHaveLength(3);
    expect(new Set(ends).size, drawn.lines.join('\n')).toBe(3);
    expect(named(sharedCells(drawn.layout).filter((s) => s.a.style !== s.b.style)), drawn.lines.join('\n')).toEqual([]);
    // The dotted line does not branch off the plain one.
    expect(drawn.lines.join('\n')).not.toMatch(/┄[┤┴┬┼]/);
  });

  it('leave the box of five lines each by a cell of its own', () => {
    const drawn = drawText(fixture('merged-port-2.mmd'), 80, {});
    for (const id of ['N0', 'N2']) {
      const ends = endCells(drawn.layout, id);
      expect(new Set(ends).size, `${id}\n${drawn.lines.join('\n')}`).toBe(ends.length);
    }
    expect(named(sharedCells(drawn.layout)), drawn.lines.join('\n')).toEqual([]);
  });

  it('never move a stretch or an end onto the end of another line that turns at once', () => {
    const box = (id: string, x: number, y: number, w = 9): Layout['nodes'][number] => ({ id, lane: '', rank: 0, span: 1, row: 0, x, y, w, h: 3, title: id, lines: [], shape: 'rect' });
    // Out of the bottom of A: a dotted line that turns left at once, and right of it two lines that run down side by side.
    const laid: Layout = {
      width: 30,
      height: 15,
      direction: 'TD',
      laneAxis: 'across',
      lanes: [],
      diagnostics: [],
      nodes: [box('A', 12, 0), box('B', 0, 6), box('C', 0, 11), box('D', 14, 12)],
      edges: [
        { from: 'A', to: 'B', style: 'dotted', points: [{ x: 15.5, y: 3 }, { x: 4.5, y: 3 }, { x: 4.5, y: 6 }] },
        { from: 'A', to: 'C', style: 'normal', points: [{ x: 16.5, y: 3 }, { x: 16.5, y: 9.5 }, { x: 2.5, y: 9.5 }, { x: 2.5, y: 11 }] },
        { from: 'A', to: 'D', style: 'thick', points: [{ x: 17.5, y: 3 }, { x: 17.5, y: 12 }] },
      ],
    };
    expect(renderTextLayout(laid)[3]).toBe('    ┌┄┄┄┄┄┄┄┄┄┄┘│┃');
    expect(sharedCells(laid)).toEqual([]);
    // The plain line is the left one of the two side by side: it would move left, onto the end of the dotted line.
    const moved = movedAside(laid, { x: 16, y: 5, level: false, kind: 'line' });
    expect(moved.length).toBeGreaterThan(0);
    for (const l of moved) expect(named(sharedCells(l)), renderTextLayout(l).join('\n')).toEqual([]);
  });

  it('leave the legend under the drawing as it is where a column opens above it', () => {
    // Lines of three styles, so the drawing has a legend; a column opens between two of its lines on the way.
    const drawn = drawText(fixture('legend.mmd'), 80, {});
    expect(drawn.layout.legend?.items.map((item) => [item.x, item.captionX])).toEqual([[0, 3], [10, 13], [23, 26]]);
    expect(drawn.lines.at(-1)).toBe('── Flow   ━━ Request   ┄┄ Pending');
  });

  it('never add a cell that two lines share, over generated flowcharts', () => {
    let changed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const graph = parse(generate(seed));
      const before = layoutWith(graph, cellRuler(), { maxWidth: 80, apart: false });
      const after = layoutWith(graph, cellRuler(), { maxWidth: 80 });
      if (after !== before) changed++;
      expect([seed, sharedCells(after).length]).toEqual([seed, Math.min(sharedCells(after).length, sharedCells(before).length)]);
    }
    expect(changed).toBeGreaterThan(10);
  });
});
