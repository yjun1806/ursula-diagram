// The weekly Mermaid docs check, without the network: Markdown text goes in, a fake drawing function says what draws,
// and the list of failures, the issue body and the "skipped example draws now" report come out.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript shared with the workflow
import * as check from '../scripts/mermaid-docs-check.mjs';

type Draw = (text: string) => { ok: boolean; error?: string };
type Example = { file: string; line: number; type: string; text: string };
type Result = { total: number; drawn: number; skipped: number; failures: Example[]; nowDraw: Example[]; stale: unknown[] };
const ROOT: string = check.ROOT;
const checkExamples: (examples: Example[], draw: Draw, skip?: unknown[]) => Result = check.checkExamples;
const diagramType: (text: string) => string = check.diagramType;
const ensureExamples: (examples: unknown[], docs: string) => void = check.ensureExamples;
const extractExamples: (markdown: string, file: string) => Example[] = check.extractExamples;
const fingerprint: (text: string) => string = check.fingerprint;
const firstLine: (message: string) => string = check.firstLine;
const issueBody: (result: Result, sha: string) => string = check.issueBody;
const parseSkipList: (json: string) => { file: string; hash: string }[] = check.parseSkipList;

const FENCE = '`'.repeat(3);
const doc = (...blocks: string[]): string => blocks.join('\n\nSome words between the blocks.\n\n');
const block = (lang: string, body: string, fence = FENCE): string => `${fence}${lang}\n${body}\n${fence}`;

/** A drawing function that fails with `error` for texts that contain `bad`, and draws the rest. */
const drawsUnless =
  (bad: string, error = 'error: line 1: expected a header\nmore detail'): Draw =>
  (text) =>
    text.includes(bad) ? { ok: false, error } : { ok: true };

describe('extractExamples', () => {
  it('takes the bodies of mermaid and mermaid-example fences, in order, with their line numbers', () => {
    const md = doc(block('mermaid-example', 'pie\n  "a": 1'), block('mermaid', 'flowchart TD\n  A --> B'));
    const found = extractExamples(md, 'pie.md');
    expect(found.map((e) => [e.file, e.type, e.text])).toEqual([
      ['pie.md', 'pie', 'pie\n  "a": 1'],
      ['pie.md', 'flowchart', 'flowchart TD\n  A --> B'],
    ]);
    expect(found[0]!.line).toBe(1);
    expect(found[1]!.line).toBe(8);
  });

  it('skips fences that are not examples: other languages, shell, output and zenuml fragments', () => {
    const md = doc(
      block('md', 'flowchart TD\n  A --> B'),
      block('', 'plain output'),
      block('zenuml', 'while(condition) {\n}'),
      block('javascript', 'mermaid.initialize({})'),
      block('yaml', 'config:\n  theme: dark'),
      block('mermaid-example', 'pie\n  "a": 1'),
    );
    expect(extractExamples(md, 'x.md').map((e) => e.type)).toEqual(['pie']);
  });

  it('counts an example once when its text appears twice in a file', () => {
    const md = doc(block('mermaid-example', 'pie\n  "a": 1'), block('mermaid', 'pie\n  "a": 1'));
    expect(extractExamples(md, 'pie.md')).toHaveLength(1);
  });

  it('closes a fence only at a line of at least as many backticks, so a longer fence can show a shorter one', () => {
    const inner = block('mermaid', 'pie\n  "a": 1');
    const md = `${'`'.repeat(4)}md\n${inner}\n${'`'.repeat(4)}\n\n${block('mermaid', 'gantt\n  title T')}`;
    expect(extractExamples(md, 'x.md').map((e) => e.type)).toEqual(['gantt']);
  });

  it('removes the indent of a fence inside a list item', () => {
    const md = '- an item\n\n  ```mermaid\n  flowchart TD\n    A --> B\n  ```\n';
    expect(extractExamples(md, 'x.md')[0]!.text).toBe('flowchart TD\n  A --> B');
  });

  it('ignores an empty fence and a fence that never closes', () => {
    expect(extractExamples(block('mermaid', ''), 'x.md')).toEqual([]);
    expect(extractExamples(`${FENCE}mermaid\npie\n  "a": 1\n`, 'x.md')).toEqual([]);
  });
});

describe('diagramType', () => {
  it('reads the first word after front matter, comments and directives', () => {
    expect(diagramType('flowchart TD\n  A --> B')).toBe('flowchart');
    expect(diagramType('---\ntitle: T\nconfig:\n  theme: dark\n---\nsequenceDiagram\n  A->>B: hi')).toBe('sequenceDiagram');
    expect(diagramType('%% a comment\n%%{init: {"theme": "dark"}}%%\nstateDiagram-v2\n  [*] --> A')).toBe('stateDiagram-v2');
    expect(diagramType('%%{\n  init: {}\n}%%\nxychart-beta\n  x-axis [a]')).toBe('xychart-beta');
    expect(diagramType('---\nnever closed')).toBe('unknown');
  });
});

describe('checkExamples', () => {
  const examples: Example[] = [
    ...extractExamples(doc(block('mermaid', 'pie\n  "a": 1'), block('mermaid', 'flowchart TD\n  BAD --> B')), 'a.md'),
    ...extractExamples(block('mermaid-example', 'agentflow\n  node["x"]'), 'b.md'),
  ];

  it('lists each example that does not draw, with its file, line, type and the first line of the error', () => {
    const result = checkExamples(examples, drawsUnless('BAD'), []);
    expect(result.total).toBe(3);
    expect(result.drawn).toBe(2);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatchObject({
      file: 'a.md',
      type: 'flowchart',
      error: 'error: line 1: expected a header',
    });
    expect(result.failures[0]!.line).toBeGreaterThan(1);
  });

  it('reports nothing when everything draws', () => {
    const result = checkExamples(examples, () => ({ ok: true }), []);
    expect(result).toMatchObject({ drawn: 3, skipped: 0, failures: [], nowDraw: [], stale: [] });
  });

  it('leaves a skipped example that still fails out of the failures', () => {
    const skip = [{ file: 'b.md', hash: fingerprint(examples[2]!.text), reason: 'not read yet' }];
    const result = checkExamples(examples, drawsUnless('agentflow'), skip);
    expect(result).toMatchObject({ drawn: 2, skipped: 1, failures: [], nowDraw: [], stale: [] });
  });

  it('reports a skipped example that draws now, with the reason it was skipped', () => {
    const skip = [{ file: 'b.md', hash: fingerprint(examples[2]!.text), reason: 'not read yet' }];
    const result = checkExamples(examples, () => ({ ok: true }), skip);
    expect(result.nowDraw).toHaveLength(1);
    expect(result.nowDraw[0]).toMatchObject({ file: 'b.md', type: 'agentflow', reason: 'not read yet' });
    expect(result.skipped).toBe(0);
  });

  it('matches a skip entry by file and text, so the same text in another file is not skipped', () => {
    const skip = [{ file: 'other.md', hash: fingerprint(examples[2]!.text), reason: 'x' }];
    const result = checkExamples(examples, drawsUnless('agentflow'), skip);
    expect(result.failures.map((f) => f.file)).toEqual(['b.md']);
    expect(result.stale).toHaveLength(1);
  });

  it('lists skip entries that match no example as stale', () => {
    const skip = [{ file: 'a.md', hash: 'ffffffffffff', reason: 'gone' }];
    expect(checkExamples(examples, () => ({ ok: true }), skip).stale).toEqual(skip);
  });
});

describe('issueBody', () => {
  const sha = '93a4d05b99113c95dfbab6709e98efaf6e4debd2';
  const examples: Example[] = extractExamples(
    doc(block('mermaid', 'pie\n  "a": 1'), block('mermaid', 'flowchart TD\n  BAD --> B')),
    'flowchart.md',
  );

  it('names each failing example by docs file, diagram type and error, and links the line in the docs', () => {
    const body = issueBody(checkExamples(examples, drawsUnless('BAD'), []), sha);
    expect(body).toContain('2 examples');
    expect(body).toContain('1 do not draw');
    expect(body).toContain('## Examples that do not draw (1)');
    expect(body).toMatch(/\| \[flowchart\.md:\d+\]\(https:\/\/github\.com\/mermaid-js\/mermaid\/blob\/93a4d05b[0-9a-f]+\/.+#L\d+\) \| `flowchart` \| `error: line 1: expected a header` \|/);
    expect(body).toContain('BAD --> B');
    expect(body).not.toContain('more detail');
  });

  it('keeps a pipe in an error from breaking the table', () => {
    const body = issueBody(checkExamples(examples, drawsUnless('BAD', 'expected A | B'), []), sha);
    expect(body).toContain('expected A \\| B');
  });

  it('lists a skipped example that draws now under its own heading, and no failure table', () => {
    const skip = [{ file: 'flowchart.md', hash: fingerprint(examples[1]!.text), reason: 'not read yet: a thing' }];
    const body = issueBody(checkExamples(examples, () => ({ ok: true }), skip), sha);
    expect(body).toContain('## Skipped examples that draw now (1)');
    expect(body).toContain('skipped because: not read yet: a thing');
    expect(body).not.toContain('## Examples that do not draw');
  });

  it('stays under the size GitHub accepts for an issue body, even for hundreds of failures', () => {
    const many: Example[] = Array.from({ length: 600 }, (_, i) => ({
      file: 'big.md',
      line: i + 1,
      type: 'flowchart',
      text: `flowchart TD\n${'  A --> B\n'.repeat(40)}  N${i}`,
    }));
    const body = issueBody(checkExamples(many, () => ({ ok: false, error: 'error: bad' }), []), sha);
    expect(body.length).toBeLessThanOrEqual(65536);
    expect(body).toContain('## Examples that do not draw (600)');
  });
});

describe('guards', () => {
  it('stops when there are too few examples, as when the docs moved', () => {
    expect(() => ensureExamples([], '/docs')).toThrow(/did Mermaid move its syntax docs/);
    expect(() => ensureExamples(Array.from({ length: 100 }, () => ({})), '/docs')).not.toThrow();
  });

  it('cuts an error to its first non-empty line', () => {
    expect(firstLine('\n  \nerror: line 3: bad\nhint: more')).toBe('error: line 3: bad');
    expect(firstLine('')).toBe('no message');
    expect(firstLine('x'.repeat(300))).toHaveLength(200);
  });

  it('refuses a skip list entry without a reason', () => {
    expect(() => parseSkipList('[{"file":"a.md","hash":"abc"}]')).toThrow(/reason/);
    expect(() => parseSkipList('{}')).toThrow(/array/);
  });

  it('the skip list in the repository is valid and gives a reason for every entry', () => {
    const list = parseSkipList(readFileSync(join(ROOT, 'scripts', 'mermaid-docs-skip.json'), 'utf8'));
    expect(list.length).toBeGreaterThan(0);
    const keys = list.map((s) => `${s.file}#${s.hash}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
