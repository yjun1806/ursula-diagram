import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkDetails, checkLines, selectFrontEnd } from '../src/index.ts';
import { checkReport } from '../src/command/draw.ts';
import { edgeLine } from '../src/layered/details.ts';
import type { DrawRequest } from '../src/command/args.ts';
import type { Layout } from '../src/index.ts';
import * as fixtures from './fixtures.ts';

const root = new URL('..', import.meta.url).pathname;
const run = (args: string[], input?: string) => spawnSync(process.execPath, [`${root}src/cli.ts`, ...args], { encoding: 'utf8', ...(input === undefined ? {} : { input }) });
const examples = readdirSync(`${root}examples`).filter((f) => f.endsWith('.mmd'));
const plain: DrawRequest = { format: 'svg', legend: true, color: false, check: false, fix: false };
/** One small diagram of each type whose terminal drawing is laid out as nodes and lines. */
const SOURCES: Record<string, string> = {
  flowchart: 'flowchart LR\n  A --> B\n  B --> C\n  A --> C\n',
  state: 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy\n  Busy --> Idle\n  Busy --> [*]\n',
  class: 'classDiagram\n  Animal <|-- Dog\n  Animal <|-- Cat\n  Dog --> Bone\n',
  er: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER ||--|{ ITEM : holds\n',
  c4: 'C4Context\n  Person(user, "User")\n  System(shop, "Shop")\n  System_Ext(pay, "Payments")\n  Rel(user, shop, "Buys")\n  Rel(shop, pay, "Charges")\n',
  requirement: 'requirementDiagram\n  requirement login {\n    id: 1\n    text: users sign in\n    risk: low\n    verifymethod: test\n  }\n  element app {\n    type: service\n  }\n  app - satisfies -> login\n',
};

const crossed = `flowchart LR
  A --> C
  B --> D
  A --> D
  B --> C
  C --> E
  D --> E
`;

const sources: Array<[string, string]> = [
  ['crossed', crossed],
  ...(Object.entries(fixtures) as Array<[string, unknown]>).filter((e): e is [string, string] => typeof e[1] === 'string' && /^(flowchart|graph|swimlane-beta)/.test(e[1])),
  ...examples.map((f): [string, string] => [f, readFileSync(`${root}examples/${f}`, 'utf8')]),
];
const layouts = sources
  .map(([name, src]) => [name, src, selectFrontEnd(src).json(src, 'svg', {})] as const)
  .filter((x): x is readonly [string, string, Layout] => typeof x[2] === 'object' && x[2] !== null && 'edges' in x[2] && 'diagnostics' in x[2]);

describe('checkDetails', () => {
  it('has inputs with crossings to look at', () => {
    expect(layouts.filter(([, , l]) => l.diagnostics.some((d) => d.kind === 'crossing')).length).toBeGreaterThan(0);
  });

  it.each(layouts.map(([name, src, l]) => [name, src, l] as const))('%s: names as many crossing pairs as the summary counts', (_, src, l) => {
    const summary = Number(/crossings (\d+)/.exec(checkLines(l)[0] ?? '')?.[1]);
    const lines = checkDetails(l, src).filter((x) => x.startsWith('crossing: '));
    const more = Number(/and (\d+) more/.exec(lines.at(-1) ?? '')?.[1] ?? 0);
    expect(lines.filter((x) => !x.includes(' more')).length + more).toBe(summary);
  });

  it.each(layouts.filter(([, src]) => /^(flowchart|graph|swimlane-beta)/m.test(src)).map(([name, src, l]) => [name, src, l] as const))(
    '%s: every line number it gives is a line that writes that edge',
    (_, src, l) => {
      const rows = src.split('\n');
      for (const text of checkDetails(l, src)) {
        for (const m of text.matchAll(/(\S+) --> (\S+) \(line (\d+)\)/g)) {
          const row = rows[Number(m[3]) - 1] ?? '';
          expect(row, text).toContain(m[1]);
          expect(row, text).toContain(m[2]);
        }
      }
    },
  );

  it('names the line that writes an edge in its own direction when both directions are written', () => {
    const src = 'flowchart LR\n  A --> B\n  B --> A\n  A --> C\n  C --> D\n  B --> D\n  D --> A\n  C --> B\n';
    const details = checkDetails(selectFrontEnd(src).json(src, 'svg', {}) as Layout, src).join('\n');
    expect(details).toContain('B --> A (line 3)');
    expect(details).not.toMatch(/B --> A \(line 2\)/);
    const state = 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Run\n  Run --> Idle\n  Run --> [*]\n';
    expect(checkDetails(selectFrontEnd(state).json(state, 'svg', {}) as Layout, state)).toContain('bends: Run --> Idle (line 4) 2');
  });

  it("writes a state diagram's start and end as [*], with the line", () => {
    const src = 'stateDiagram-v2\n    [*] --> Still\n    Still --> [*]\n\n    Still --> Moving\n    Moving --> Still\n    Moving --> Crash\n    Crash --> [*]\n';
    const details = checkDetails(selectFrontEnd(src).json(src, 'svg', {}) as Layout, src);
    expect(details).toContain('bends: Still --> [*] (line 3) 2, Moving --> Still (line 6) 2');
    expect(details.join('\n')).not.toMatch(/\[\*\](start|end)/);
  });

  it('falls back to a line written the other way round', () => {
    expect(edgeLine(['flowchart LR', '  B <-- A'], 'A', 'B')).toBe(2);
    expect(edgeLine(['flowchart LR', '  A --> B', '  B --> A'], 'B', 'A')).toBe(3);
  });

  it('writes the pairs, then the most bent lines', () => {
    const l = selectFrontEnd(crossed).json(crossed, 'svg', {}) as Layout;
    const details = checkDetails(l, crossed);
    expect(details[0]).toMatch(/^crossing: \S+ --> \S+ \(line \d\) crosses \S+ --> \S+ \(line \d\)$/);
  });
});

describe('--format check', () => {
  it.each(examples)('%s: starts with the lines it printed before', (name) => {
    const src = readFileSync(`${root}examples/${name}`, 'utf8');
    const laid = selectFrontEnd(src).json(src, 'svg', {});
    const out = run([`${root}examples/${name}`, '--format', 'check']).stdout;
    if (typeof laid === 'object' && laid !== null && 'edges' in laid && 'diagnostics' in laid) expect(out.startsWith(`${checkLines(laid as Layout).join('\n')}\n`)).toBe(true);
  });
});

describe('--check', () => {
  it.each(examples)('%s: the drawing on stdout, the check report on stderr, code 0', (name) => {
    const file = `${root}examples/${name}`;
    const report = run([file, '--format', 'check']).stdout;
    const src = readFileSync(file, 'utf8');
    for (const args of [['--format', 'text', '--width', '100'], ['--format', 'svg'], ['--format', 'text-svg', '--width', '100']]) {
      const both = run([file, ...args, '--check']);
      expect(both.status).toBe(0);
      expect(both.stdout).toBe(run([file, ...args]).stdout);
      // Beside a terminal drawing the report counts that drawing, at its width; beside an SVG it is `--format check`.
      const terminal = args[1] !== 'svg';
      expect(both.stderr).toBe(terminal ? checkReport(src, { ...plain, format: args[1] as 'text' | 'text-svg', width: 100, check: true }, true) : report);
      expect(both.stderr).not.toContain('note: this check reads');
    }
  });

  it('counts the crossings and bends of the terminal drawing beside it, not those of the svg layout', () => {
    const src = 'flowchart LR\n  A --> B\n  A --> C\n  B --> D\n  C --> D\n  A --> D\n  D --> A\n  B --> C\n';
    const text = run(['--format', 'text', '--check'], src);
    // Every crossing of a terminal drawing is one `┼`.
    const drawn = [...text.stdout].filter((ch) => ch === '┼').length;
    expect(drawn).toBeGreaterThan(0);
    expect(text.stderr.split('\n')[0]).toMatch(new RegExp(`· crossings ${drawn}$`));
    const svg = run(['--format', 'svg', '--check'], src).stderr;
    expect(svg).toBe(run(['--format', 'check'], src).stdout);
    expect(svg.split('\n')[0]).not.toBe(text.stderr.split('\n')[0]);
    expect(run(['--format', 'text', '--check'], 'flowchart LR\n  A --> B\n').stderr).toBe('composition lanes · bends 0 · crossings 0\n');
    expect(run(['--help']).stdout).toContain('beside text or text-svg it counts the terminal drawing');
  });

  it('counts the terminal drawing at the width it is held to', () => {
    const src = readFileSync(`${root}examples/order-flow.mmd`, 'utf8');
    for (const width of [80, 140]) {
      const out = run(['--format', 'text', '--width', String(width), '--check'], src);
      expect(out.status).toBe(0);
      expect(out.stderr).toBe(checkReport(src, { ...plain, format: 'text', width, check: true }, true));
    }
  });

  it.each(['flowchart', 'state', 'class', 'er', 'c4', 'requirement'])('%s gives the layout of its terminal drawing', (name) => {
    const src = SOURCES[name] as string;
    const frontEnd = selectFrontEnd(src);
    expect(frontEnd.name).toBe(name);
    const laid = frontEnd.textLayout?.(src, 100, {});
    expect(laid?.nodes.length).toBeGreaterThan(0);
    expect(run(['--format', 'text', '--check'], src).stderr).toMatch(/^composition \w+ · bends \d+ · crossings \d+\n/);
  });

  it('prints no report when the drawing fails', () => {
    const r = run(['--format', 'text', '--width', '8', '--check'], 'flowchart LR\nA[First box] --> B[Second box]\n');
    expect(r.status).toBe(3);
    expect(r.stderr).not.toMatch(/composition/);
  });
});

describe('notes from the front end', () => {
  it('tells an agent that a Gantt chart has no tasks', () => {
    const out = checkReport('gantt\n  tickInterval 1week\n', { format: 'check' } as DrawRequest);
    expect(out).toContain('no checks for this kind of diagram');
    expect(out).toMatch(/note: the chart has no tasks/);
  });
  it('adds no note to a Gantt chart with tasks', () => {
    const out = checkReport('gantt\n  dateFormat YYYY-MM-DD\n  Build : 2026-01-01, 3d\n', { format: 'check' } as DrawRequest);
    expect(out).not.toMatch(/note:/);
  });
});

describe('notes from the front end, sequence', () => {
  it('does not print the note boxes of a sequence diagram as notes', () => {
    const out = checkReport('sequenceDiagram\n  A->>B: hi\n  Note over A,B: a box\n', { format: 'check' } as DrawRequest);
    expect(out).not.toMatch(/object Object/);
    expect(out).not.toMatch(/^note:/m);
  });
});
