import { describe, expect, it } from 'vitest';
import { cellRuler, layout, parse, renderText } from '../src/index.ts';
import { layeredRuler } from '../src/layered/index.ts';
import { textCost } from '../src/layout/text-cost.ts';
import type { Breaks } from '../src/layout/text-intact.ts';
import { breaksOf } from '../src/layout/text-intact.ts';
import { ownWidths } from '../src/layout/text-own.ts';
import { renderTextLayout } from '../src/render/text.ts';
import type { Graph, Layout } from '../src/types.ts';

const text = (src: string, width = 80): string[] => {
  const out = renderText(src, width);
  return 'lines' in out ? out.lines : [];
};

const labelsOf = (graph: Graph): string[] => graph.edges.flatMap((e) => (e.label === undefined || e.label === '' ? [] : [e.label]));
const breaks = (l: Layout, graph: Graph, width: number): Breaks => breaksOf(l, renderTextLayout(l, width), labelsOf(graph));
const widthOf = (l: Layout, id: string): number => l.nodes.find((n) => n.id === id)?.w ?? 0;

/** A flowchart of one to three bands, made from a seed. */
function generate(seed: number): string {
  let s = seed;
  const rand = (n: number): number => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s % n;
  };
  const names = ['Go', 'Check the order', 'Pay', 'Pack', 'Ship it today', 'Tell', 'End', 'A much longer step here', 'Wait'];
  const count = 3 + rand(6);
  const lines = [`flowchart ${rand(2) === 0 ? 'TD' : 'LR'}`];
  for (let i = 0; i < count; i++) lines.push(`  n${i}[${names[rand(names.length)]}]`);
  for (let i = 1; i < count; i++) lines.push(`  n${rand(i)} -->${rand(3) === 0 ? '|yes|' : ''} n${i}`);
  for (let i = 0; i < rand(3); i++) lines.push(`  n${rand(count)} --> n${rand(count)}`);
  return lines.join('\n');
}

const FAN = 'flowchart TD\n  A[Go] --> B[A much longer label here]\n  A --> C[Mid size]\n  B --> D[x]';

/** Bands side by side: with boxes of their own width the dotted line back to the first band runs right along the rule between two bands. */
const BANDS = 'flowchart LR\n  subgraph Client\n    UI[Web app]\n    Cache[(Local cache)]\n  end\n  subgraph Services\n    API[API gateway]\n    Auth[Auth service]\n    Orders[Order service]\n  end\n  subgraph Storage\n    DB[(Orders DB)]\n  end\n  UI --> API\n  UI --> Cache\n  API --> Auth\n  API --> Orders\n  Orders --> DB\n  Auth -. token .-> UI';

describe('the boxes of a terminal drawing', () => {
  it('are as wide as their own text needs', () => {
    expect(text(FAN)).toEqual([
      '                           ╭────╮',
      '                           │ Go │',
      '                           ╰────╯',
      '                             │',
      '             ┌───────────────┴────────┐',
      '             ▼                        ▼',
      '╭──────────────────────────╮     ╭──────────╮',
      '│ A much longer label here │     │ Mid size │',
      '╰──────────────────────────╯     ╰──────────╯',
      '             │',
      '             ▼',
      '           ╭───╮',
      '           │ x │',
      '           ╰───╯',
    ]);
  });

  it('are as wide as the widest when asked for with one width', () => {
    const same = layout(parse(FAN), cellRuler(), { maxWidth: 80, ownWidths: false });
    expect(new Set(same.nodes.map((n) => n.w))).toEqual(new Set([28]));
    const own = layout(parse(FAN), cellRuler(), { maxWidth: 80 });
    expect(['A', 'B', 'C', 'D'].map((id) => widthOf(own, id))).toEqual([6, 28, 12, 5]);
    expect(own.width).toBeLessThan(same.width);
  });

  it('give up the columns they leave, so that a row of them is narrower and its lines are as long as they were', () => {
    expect(text('flowchart LR\n  A[Start here] --> B[Is it ok to go on?] --> C[Do]')).toEqual([
      '╭────────────╮   ╭────────────────────╮   ╭────╮',
      '│ Start here │──▶│ Is it ok to go on? │──▶│ Do │',
      '╰────────────╯   ╰────────────────────╯   ╰────╯',
    ]);
  });

  it('keep their left sides in line in a column of a flow written from left to right', () => {
    expect(text('flowchart LR\n  A[Go] --> B[A much longer label here]\n  A --> C[Mid size]\n  B --> D[x]', 100)).toEqual([
      '         ╭──────────────────────────╮   ╭───╮',
      '       ┌▶│ A much longer label here │──▶│ x │',
      '╭────╮ │ ╰──────────────────────────╯   ╰───╯',
      '│ Go │─┤',
      '╰────╯ │ ╭──────────╮',
      '       └▶│ Mid size │',
      '         ╰──────────╯',
    ]);
  });

  it('write a label in the middle of its line again when the line got longer', () => {
    const lines = text('stateDiagram-v2\n  state check <<choice>>\n  [*] --> IsPositive\n  IsPositive --> check\n  check --> False: if n < 0\n  check --> True : if n >= 0');
    expect(lines.join('\n')).toContain('│   │─── if n >= 0 ────▶│ True │');
  });

  it('leave a note beside a box and that box as wide as they were', () => {
    const lines = text('stateDiagram-v2\n  [*] --> On\n  On --> Finished\n  note right of On : stays lit');
    expect(lines.join('\n')).toContain('│    On    │┄┄┄│            │');
  });

  it('stay as wide as the widest where their own width would break something', () => {
    const graph = parse(BANDS);
    const same = layout(graph, cellRuler(), { maxWidth: 80, ownWidths: false });
    const forced = ownWidths(same, layeredRuler(cellRuler()), 1);
    expect(forced).not.toBe(same);
    expect(breaks(forced, graph, 80).hugging).toBeGreaterThan(breaks(same, graph, 80).hugging);
    expect(layout(graph, cellRuler(), { maxWidth: 80 })).toEqual(same);
    expect(text(BANDS).join('\n')).toContain('│    Web app    │──▶│  API gateway  │──▶│ Order service │──▶│   Orders DB   │');
  });

  it('never break more, cross more lines or make a drawing wider than boxes of one width do', () => {
    let narrower = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const graph = parse(generate(seed));
      const [own, same] = [layout(graph, cellRuler(), { maxWidth: 100 }), layout(graph, cellRuler(), { maxWidth: 100, ownWidths: false })];
      const [mine, theirs] = [breaks(own, graph, 100), breaks(same, graph, 100)];
      for (const k of Object.keys(mine) as Array<keyof Breaks>) expect([seed, k, mine[k]]).toEqual([seed, k, Math.min(mine[k], theirs[k])]);
      expect(textCost(own).crossings).toBeLessThanOrEqual(textCost(same).crossings);
      expect(own.width).toBeLessThanOrEqual(same.width);
      if (own.width < same.width) narrower++;
    }
    expect(narrower).toBeGreaterThan(20);
  });
});
