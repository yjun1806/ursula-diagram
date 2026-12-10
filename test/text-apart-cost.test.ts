import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cellRuler, parse, renderTextLayout } from '../src/index.ts';
import type { Layout } from '../src/index.ts';
import { drawText } from '../src/flowchart-frontend.ts';
import { layoutWith, takingApart } from '../src/layout/index.ts';
import type { Beside } from '../src/layout/text-intact.ts';
import { breaksOf } from './text-intact.ts';

const fixture = (name: string): string => readFileSync(join(import.meta.dirname, 'fixtures-apart', name), 'utf8');

/** The cells of candidate drawings the step may write out for one drawing. */
const CELLS = 400_000;
const cellsIn = (l: Layout): number => Math.ceil(l.width) * Math.ceil(l.height);

/** How many pairs stand side by side along a column, or a line along the side of a box. */
function beside(l: Layout): number {
  const found: Beside[] = [];
  breaksOf(l, renderTextLayout(l, 240), undefined, undefined, found);
  return found.filter((b) => !b.level || b.kind === 'box').length;
}

describe('the cost of taking lines apart in a large terminal drawing', () => {
  // Generated flowcharts written from left to right, drawn as wide as they fit: dozens of pairs stand side by side in each.
  it.each([
    ['large-40.mmd', 40, 58, 200],
    ['large-50.mmd', 48, 62, 240],
  ])('is bounded by the cells of the drawing %s, not by how many pairs stand side by side in it', (name, boxes, lines, width) => {
    const graph = parse(fixture(name));
    expect([graph.nodes.length, graph.edges.length]).toEqual([boxes, lines]);
    const given = layoutWith(graph, cellRuler(), { maxWidth: width, apart: false });
    const before = takingApart.evaluations;
    const taken = layoutWith(graph, cellRuler(), { maxWidth: width });
    const spent = takingApart.evaluations - before;
    // The step ran and took pairs apart, and stopped with pairs left: it wrote out no more candidates than the budget pays for.
    expect(spent).toBeGreaterThan(0);
    expect(beside(taken)).toBeLessThan(beside(given));
    expect(beside(taken)).toBeGreaterThan(20);
    expect(spent).toBeLessThanOrEqual(Math.ceil(CELLS / cellsIn(given)));
    expect(spent).toBeLessThanOrEqual((boxes + lines) / 4);
    // The same graph gives the same drawing again, at the same cost.
    const again = layoutWith(parse(fixture(name)), cellRuler(), { maxWidth: width });
    expect(takingApart.evaluations - before).toBe(2 * spent);
    expect(renderTextLayout(again, width)).toEqual(renderTextLayout(taken, width));
  });

  it('stops by itself, far within the count, once a round over all the pairs takes none apart', () => {
    const before = takingApart.evaluations;
    const drawn = drawText(fixture('merged-port.mmd'), 80, {});
    const spent = takingApart.evaluations - before;
    // Pairs are left that no step takes apart, and the work done is a small part of what the count allows.
    expect(spent).toBeGreaterThan(0);
    expect(beside(drawn.layout)).toBeGreaterThan(0);
    expect(spent * cellsIn(drawn.layout)).toBeLessThan(CELLS / 4);
  });
});
