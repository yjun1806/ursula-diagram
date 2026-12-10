// The GitHub Action in action/: finding the Mermaid blocks of a Markdown file with their lines, placing an error on
// the line of the Markdown file, the pull request comment, the names of the SVG files, and a whole run in a
// throwaway git repository with the bundled command.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import MarkdownIt from 'markdown-it';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript run by the action
import { LIMIT, MARKER, codeBlock, commentBody } from '../action/comment.mjs';
// @ts-expect-error plain JavaScript run by the action
import { draw } from '../action/draw.mjs';
// @ts-expect-error plain JavaScript run by the action
import { fences, markdownLine, mermaidBlocks } from '../action/fences.mjs';
// @ts-expect-error plain JavaScript run by the action
import { globToRegExp, isMarkdown, patterns, select, svgPath, svgTargets, svgWrites } from '../action/files.mjs';
// @ts-expect-error plain JavaScript run by the action
import { git } from '../action/git.mjs';
// @ts-expect-error plain JavaScript run by the action
import { github } from '../action/github.mjs';
// @ts-expect-error plain JavaScript run by the action
import { annotation, blockError, parseReport, plainLine, relocateReport } from '../action/report.mjs';
// @ts-expect-error plain JavaScript run by the action
import { run } from '../action/run.mjs';

type Block = { index: number; line: number; source: string };
const blocks = (text: string): Block[] => mermaidBlocks(text);

describe('mermaidBlocks', () => {
  it('returns each block with the line of its opening fence', () => {
    const text = ['# Title', '', '```mermaid', 'flowchart LR', '  A --> B', '```', '', 'Text.', '', '```mermaid', 'pie', '```', ''].join('\n');
    expect(blocks(text)).toEqual([
      { index: 1, line: 3, source: 'flowchart LR\n  A --> B\n' },
      { index: 2, line: 10, source: 'pie\n' },
    ]);
  });

  it('reads tilde fences and longer fences, closed only by a fence as long', () => {
    const text = ['~~~mermaid', 'flowchart LR', '```', 'A --> B', '~~~', '', '`````mermaid', 'pie', '```', '````', '`````'].join('\n');
    expect(blocks(text)).toEqual([
      { index: 1, line: 1, source: 'flowchart LR\n```\nA --> B\n' },
      { index: 2, line: 7, source: 'pie\n```\n````\n' },
    ]);
  });

  it('skips other languages, and Mermaid shown inside a longer fence', () => {
    const text = ['```js', 'const a = "```mermaid";', '```', '', '````markdown', '```mermaid', 'flowchart LR', '```', '````', '', '```mermaid', 'pie', '```'].join('\n');
    expect(blocks(text)).toEqual([{ index: 1, line: 11, source: 'pie\n' }]);
  });

  it('takes the indentation of a fence inside a list item off its lines', () => {
    const text = ['1. Step', '', '   ```mermaid', '   flowchart LR', '     A --> B', ' short', '   ```', '', '2. Next'].join('\n');
    expect(blocks(text)).toEqual([{ index: 1, line: 3, source: 'flowchart LR\n  A --> B\nshort\n' }]);
  });

  it('accepts extra words after mermaid and any case, but not another first word', () => {
    const text = ['```mermaid title="Flow" {1}', 'pie', '```', '```Mermaid', 'pie', '```', '```mermaidx', 'pie', '```', '```text mermaid', 'pie', '```'].join('\n');
    expect(blocks(text).map((b) => b.line)).toEqual([1, 4]);
  });

  it('counts lines the same with CRLF line ends and drops the carriage returns', () => {
    const text = ['intro', '', '```mermaid', 'flowchart LR', '  A --> B', '```', '', '```mermaid', 'pie', '```'].join('\r\n');
    expect(blocks(text)).toEqual([
      { index: 1, line: 3, source: 'flowchart LR\n  A --> B\n' },
      { index: 2, line: 8, source: 'pie\n' },
    ]);
  });

  it('runs an unclosed fence to the end of the text', () => {
    expect(blocks('```mermaid\nflowchart LR\n  A --> B')).toEqual([{ index: 1, line: 1, source: 'flowchart LR\n  A --> B\n' }]);
  });

  it('does not take inline code with three backticks for a fence', () => {
    expect(fences('```mermaid``` is how a block starts\n\ntext\n')).toEqual([]);
  });

  it('skips a fence inside an HTML comment, and reads the one after it', () => {
    const text = ['<!--', '```mermaid', 'flowchart LR', '  A --x> B[', '```', '-->', '', '<!-- one line -->', '```mermaid', 'pie', '```', '', '- <!-- in an item', '  ```mermaid', '  nonsense', '  ```', '  -->'].join('\n');
    expect(blocks(text)).toEqual([{ index: 1, line: 9, source: 'pie\n' }]);
  });

  it('reads a fence after text that only mentions a comment, as Markdown shows it', () => {
    expect(blocks(['Write `<!--` to open a comment.', '```mermaid', 'pie', '```'].join('\n')).map((b) => b.line)).toEqual([2]);
  });

  it('skips a fence indented four or more columns outside a list: that is an indented code block', () => {
    const text = ['Text.', '', '    ```mermaid', '    flowchart LR', '    Q --x> R[', '    ```', '', '\t```mermaid', '\tnonsense', '\t```', '', '   ```mermaid', '   pie', '   ```'].join('\n');
    expect(blocks(text)).toEqual([{ index: 1, line: 12, source: 'pie\n' }]);
  });

  it('counts the indentation of a fence from the text of its list item', () => {
    const text = [
      '1. Step',
      '',
      '    ```mermaid',
      '    pie',
      '    ```',
      '',
      '- outer',
      '  - inner',
      '',
      '      ```mermaid',
      '      flowchart LR',
      '      ```',
      '',
      '          ```mermaid',
      '          nonsense',
      '          ```',
      '',
      'Back at the margin.',
      '',
      '    ```mermaid',
      '    nonsense',
      '    ```',
    ].join('\n');
    expect(blocks(text)).toEqual([
      { index: 1, line: 3, source: 'pie\n' },
      { index: 2, line: 10, source: 'flowchart LR\n' },
    ]);
  });

  it('reads the same fences as a Markdown parser in documents put together at random', () => {
    const parser = new MarkdownIt({ html: true });
    const shown = (text: string): number[] =>
      parser
        .parse(text, {})
        .filter((t) => t.type === 'fence' && t.info.trim().split(/\s+/)[0]!.toLowerCase() === 'mermaid')
        .map((t) => t.map![0] + 1);
    let seed = 7;
    const pick = (n: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const indent = (): string => ' '.repeat([0, 0, 0, 1, 2, 3, 4, 4, 5, 6, 8, 10][pick(12)]!);
    const fenced = (fence: string, info: string) => (): string[] => {
      const i = indent();
      return [`${i}${fence}${info}`, `${i}pie`, `${i}${fence}`];
    };
    const one = ['', '', 'text here', '- item', '1. step', '  - nested', '    - deep', '# Heading', '<!--', '-->', '<!-- one -->', '- - -', '***'];
    const more = ['text <!-- c', '10. ten', '-   wide', '+ plus', '   - three', '-      far', '-', '2)', '  lazy text', '\tTabbed', '- <!-- c', '  -->', '      text deep'];
    const parts: (() => string[])[] = [
      ...[...one, ...more].map((l) => () => [l]),
      () => [`${indent()}text here`],
      fenced('```', 'mermaid'),
      fenced('~~~', 'mermaid'),
      fenced('```', 'js'),
    ];
    for (let n = 0; n < 4000; n++) {
      const text = Array.from({ length: 2 + pick(9) }, () => parts[pick(parts.length)]!()).flat().join('\n');
      expect(blocks(text).map((b) => b.line), JSON.stringify(text)).toEqual(shown(text));
    }
  });

  it('does not take a thematic break for a list item', () => {
    expect(blocks(['- - -', '', '    ```mermaid', '    nonsense', '    ```'].join('\n'))).toEqual([]);
  });
});

describe('the line of an error in the Markdown file', () => {
  it('is the line of the fence plus the line inside the block', () => {
    expect(markdownLine(10, 1)).toBe(11);
    expect(markdownLine(10, 3)).toBe(13);
    expect(markdownLine(10, null)).toBe(11);
  });

  it('points at the wrong line of a real block, as the command reports it', () => {
    const text = ['# Doc', '', 'Some text.', '', '```mermaid', 'flowchart LR', '  A --> B', '  B --x> C[oops', '```', ''].join('\n');
    const [block] = blocks(text);
    const out = draw(block!.source, ['--format', 'svg']);
    expect(out.code).toBe(1);
    const error = blockError('docs/a.md', block, out.stderr);
    expect(error.line).toBe(8);
    expect(text.split('\n')[error.line - 1]).toBe('  B --x> C[oops');
    expect(error.message).toContain("unsupported syntax near '--x> C[oops'");
    expect(error.message).not.toContain('|');
  });

  it('falls back to the fence when the report names no line', () => {
    expect(blockError('a.md', { index: 1, line: 7, source: '' }, 'error: internal: boom\n').line).toBe(7);
  });
});

describe('the error report', () => {
  const report = "error: line 3: unsupported syntax near '--x> C'\n  3 |   B --x> C\n    |     ^^^^\ndid you mean: -->\nexample: a --> b\n";

  it('is read into line, message and the lines that are not the quoted source', () => {
    expect(parseReport(report)).toEqual({ line: 3, message: "unsupported syntax near '--x> C'", details: ['did you mean: -->', 'example: a --> b'] });
  });

  it('is renumbered to the lines of the Markdown file, the caret still under its word', () => {
    expect(relocateReport(report, 5).split('\n').slice(0, 3)).toEqual(["error: line 8: unsupported syntax near '--x> C'", '  8 |   B --x> C', '    |     ^^^^']);
    const far = relocateReport(report, 1230).split('\n');
    expect(far[1]).toBe('1233 |   B --x> C');
    expect(far[2]!.indexOf('^')).toBe(far[1]!.indexOf('--x>'));
  });

  it('becomes a workflow command with the file, the line and an escaped message', () => {
    expect(annotation('error', { file: 'docs/a,b.md', line: 8, title: 'Mermaid error' }, 'bad: 100%\nexample: a --> b')).toBe(
      '::error file=docs/a%2Cb.md,line=8,title=Mermaid error::bad: 100%25%0Aexample: a --> b',
    );
  });
});

describe('a plain line of the log', () => {
  const line = (text: string): string => plainLine(text);

  it('is left as it is when it holds nothing the runner reads', () => {
    expect(line('wrote docs/guide.1.svg')).toBe('wrote docs/guide.1.svg');
    expect(line('2 Mermaid blocks in a::b.md')).toBe('2 Mermaid blocks in a::b.md');
  });

  it('never starts with ::, which the runner reads as a workflow command, with or without spaces before it', () => {
    expect(line('::warning title=FAKE::x')).not.toMatch(/^\s*::/);
    expect(line('  \t::stop-commands::t')).not.toMatch(/^\s*::/);
    expect(line('::warning title=FAKE::x')).toContain('warning title=FAKE');
  });

  it('stays one line: a line break inside it would start a line of its own', () => {
    expect(line('a\n::stop-commands::t.md')).toBe('a%0A::stop-commands::t.md');
    expect(line('a\r\n::add-mask::x')).toBe('a%0D%0A::add-mask::x');
  });

  it('holds no ##[, the older form of a workflow command, which the runner reads anywhere in a line', () => {
    expect(line('wrote a ##[error]b.1.svg')).not.toContain('##[');
    expect(line('###[warning]x')).not.toContain('##[');
  });
});

describe('the files', () => {
  it('are Markdown by their extension', () => {
    expect(['a.md', 'b.MD', 'c.markdown', 'd.mdx', 'e.txt', 'md'].filter(isMarkdown)).toEqual(['a.md', 'b.MD', 'c.markdown', 'd.mdx']);
  });

  it('are chosen by globs, one per line, with ! to exclude', () => {
    const all = ['README.md', 'docs/a.md', 'docs/deep/b.md', 'docs/a.txt', 'src/x.ts'];
    expect(patterns(' README.md \n\n# note\n./docs/**/*.md\n')).toEqual(['README.md', 'docs/**/*.md']);
    expect(select(all, ['README.md', 'docs/**/*.md'])).toEqual(['README.md', 'docs/a.md', 'docs/deep/b.md']);
    expect(select(all, ['docs/*.md'])).toEqual(['docs/a.md']);
    expect(select(all, ['**/*.md', '!docs/deep/**'])).toEqual(['README.md', 'docs/a.md']);
    expect(globToRegExp('a.md').test('axmd')).toBe(false);
  });

  it('name each SVG after the Markdown file and the number of the block', () => {
    expect(svgPath('README.md', 1)).toBe('README.1.svg');
    expect(svgPath('docs/guide.md', 2)).toBe('docs/guide.2.svg');
    expect(svgPath('docs/guide.md', 2, 'diagrams')).toBe('docs/diagrams/guide.2.svg');
    expect(svgPath('docs/guide.md', 1, '../assets')).toBe('assets/guide.1.svg');
    expect(() => svgPath('README.md', 1, '../out')).toThrow(/leaves the repository/);
    expect(() => svgPath('README.md', 1, '/tmp')).toThrow(/leaves the repository/);
  });

  it('give a path to the first block that asks for it, and name the blocks that lose it', () => {
    const block = (index: number): Block => ({ index, line: index * 10, source: '' });
    const drawn = [
      { file: 'docs/a.md', block: block(1), svg: null },
      { file: 'docs/a.md', block: block(2), svg: '<svg>md 2</svg>' },
      { file: 'docs/a.mdx', block: block(1), svg: '<svg>mdx 1</svg>' },
      { file: 'docs/a.mdx', block: block(2), svg: '<svg>mdx 2</svg>' },
      { file: 'docs/a.mdx', block: block(3), svg: '<svg>mdx 3</svg>' },
    ];
    const { kept, collisions } = svgTargets(drawn, '') as { kept: { path: string; file: string }[]; collisions: { path: string; file: string; first: string }[] };
    expect(kept.map((k) => `${k.file} -> ${k.path}`)).toEqual(['docs/a.md -> docs/a.2.svg', 'docs/a.mdx -> docs/a.3.svg']);
    // The block with an error keeps its path: the SVG it had is not replaced by the drawing of another file.
    expect(collisions.map((c) => `${c.file} loses ${c.path} to ${c.first}`)).toEqual(['docs/a.mdx loses docs/a.1.svg to docs/a.md', 'docs/a.mdx loses docs/a.2.svg to docs/a.md']);
    expect(svgWrites(drawn, '', () => null).map((w: { path: string; content: string }) => `${w.path}=${w.content}`)).toEqual(['docs/a.2.svg=<svg>md 2</svg>', 'docs/a.3.svg=<svg>mdx 3</svg>']);
    const up = svgTargets([{ file: 'docs/x/guide.md', block: block(1), svg: 'x' }, { file: 'docs/y/guide.md', block: block(1), svg: 'y' }], '..');
    expect(up.collisions).toHaveLength(1);
  });

  it('are written only when their bytes differ, so a second run writes nothing', () => {
    const block = (index: number): Block => ({ index, line: 1, source: '' });
    const drawn = [
      { file: 'a.md', block: block(1), svg: '<svg>1</svg>' },
      { file: 'a.md', block: block(2), svg: null },
      { file: 'a.md', block: block(3), svg: '<svg>3</svg>' },
    ];
    const disk = new Map<string, string>([['a.3.svg', '<svg>old</svg>']]);
    const read = (path: string): string | null => disk.get(path) ?? null;
    const first: { path: string; content: string }[] = svgWrites(drawn, '', read);
    expect(first.map((w) => w.path)).toEqual(['a.1.svg', 'a.3.svg']);
    for (const w of first) disk.set(w.path, w.content);
    expect(svgWrites(drawn, '', read)).toEqual([]);
  });
});

describe('the pull request comment', () => {
  const block = (index: number, line: number): Block => ({ index, line, source: '' });
  const ok = { file: 'docs/a.md', block: block(1, 5), text: '╭───╮\n│ A │\n╰───╯\n', svg: '<svg/>' };
  const bad = {
    file: 'docs/a.md',
    block: block(2, 20),
    text: null,
    svg: null,
    error: { file: 'docs/a.md', line: 23, message: 'unsupported syntax', report: 'error: line 3: unsupported syntax\n  3 | x\n    | ^\n' },
  };

  it('starts with the hidden marker and shows each drawing in a code block and each error on its Markdown line', () => {
    const body: string = commentBody([ok, bad], { width: 100, link: (f: string, l: number) => `https://example.test/${f}#L${l}` });
    expect(body.startsWith(MARKER)).toBe(true);
    expect(body).toContain('2 blocks in 1 file, 1 error. Drawn at 100 columns');
    expect(body).toContain('**[`docs/a.md:5`](https://example.test/docs/a.md#L5)**\n\n```text\n╭───╮\n│ A │\n╰───╯\n```');
    expect(body).toContain('**[`docs/a.md:23`](https://example.test/docs/a.md#L23)**: error\n\n```text\nerror: line 23: unsupported syntax\n 23 | x');
  });

  it('says so when no file has a block', () => {
    expect(commentBody([], { width: 100 })).toContain('No Mermaid block');
  });

  it('fences a drawing that holds backticks with a longer fence', () => {
    expect(codeBlock('a ```` b')).toBe('`````text\na ```` b\n`````');
  });

  it('stays under the size limit and says how many blocks it left out', () => {
    const big = Array.from({ length: 40 }, (_, i) => ({ ...ok, block: block(i + 1, i * 10 + 1), text: `${'x'.repeat(3000)}\n` }));
    const body: string = commentBody(big, { width: 100 });
    expect(body.length).toBeLessThanOrEqual(LIMIT);
    const shown = body.split('```text').length - 1;
    expect(shown).toBeGreaterThan(10);
    expect(body.endsWith(`_${40 - shown} more blocks not shown: the comment would pass GitHub's size limit. Every error is in the annotations of the run._`)).toBe(true);
    expect(commentBody(big.slice(0, 3), { width: 100 })).not.toContain('not shown');
  });
});

describe('a run of the action', () => {
  const root = mkdtempSync(join(tmpdir(), 'ursula-action-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const sh = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  const remote = join(root, 'remote.git');
  const work = join(root, 'work');
  mkdirSync(remote);
  sh(remote, 'init', '--bare', '-q', '-b', 'main');
  sh(root, 'clone', '-q', remote, work);
  sh(work, 'checkout', '-q', '-b', 'topic');
  mkdirSync(join(work, 'docs'));
  writeFileSync(join(work, 'README.md'), ['# Readme', '', '```mermaid', 'flowchart LR', '  A[Start] --> B[Done]', '```', ''].join('\n'));
  writeFileSync(
    join(work, 'docs/guide.md'),
    ['# Guide', '', '```mermaid', 'flowchart LR', '  A --> B', '```', '', '1. A step', '', '   ```mermaid', '   flowchart LR', '     A --> B', '     B --x> C[oops', '   ```', ''].join('\n'),
  );
  writeFileSync(join(work, 'docs/untouched.md'), '```mermaid\nnonsense\n```\n');
  sh(work, 'add', '.');
  sh(work, '-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'docs');
  sh(work, 'push', '-q', 'origin', 'topic');

  const eventPath = join(root, 'event.json');
  writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 7, head: { ref: 'topic', sha: 'abc', repo: { full_name: 'o/r' } } } }));
  type Comment = { id: number; body: string; user: { login: string; type: string } };
  const BOT_USER = { login: 'github-actions[bot]', type: 'Bot' };
  type Result = { code: number; blocks: number; errors: number; committed: boolean; commented: boolean };
  const state = { comments: [] as Comment[], writable: true };
  const api = {
    pullFiles: async () => ['README.md', 'docs/guide.md', 'docs/gone.md', 'src/x.ts'],
    compareFiles: async () => [],
    // What the client returns: the comments holding the marker, those of a bot first.
    findComments: async (_r: string, _n: number, marker: string) => {
      const found = state.comments.filter((c) => c.body.includes(marker));
      return [...found.filter((c) => c.user.type === 'Bot'), ...found.filter((c) => c.user.type !== 'Bot')];
    },
    createComment: async (_r: string, _n: number, body: string) => {
      if (!state.writable) throw Object.assign(new Error('POST: 403 Resource not accessible by integration'), { status: 403 });
      state.comments.push({ id: state.comments.length + 1, body, user: BOT_USER });
    },
    // GitHub lets the token of a job change only the comments it wrote.
    updateComment: async (_r: string, id: number, body: string) => {
      const mine = state.comments.find((c) => c.id === id)?.user.login === BOT_USER.login;
      if (!mine) throw Object.assign(new Error('PATCH: 403 Resource not accessible by integration'), { status: 403 });
      state.comments = state.comments.map((c) => (c.id === id ? { ...c, body } : c));
    },
  };
  const go = async (inputs: Record<string, string>) => {
    const lines: string[] = [];
    const env = { GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: eventPath, ...inputs };
    const result: Result = await run({ env, cwd: work, api, git: git(work), draw, print: (l: string) => lines.push(l) });
    return { ...result, lines };
  };

  it('checks the changed Markdown files and reports the error on its line, without failing', async () => {
    const out = await go({});
    expect(out).toMatchObject({ code: 0, blocks: 3, errors: 1, committed: false, commented: false });
    const errors = out.lines.filter((l) => l.startsWith('::error'));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^::error file=docs\/guide\.md,line=13,title=Mermaid error::unsupported syntax near '--x> C\[oops'/);
    expect(readFileSync(join(work, 'docs/guide.md'), 'utf8').split('\n')[12]).toBe('     B --x> C[oops');
  });

  it('fails only with fail-on-error, and reads the files of the files input instead', async () => {
    expect((await go({ 'INPUT_FAIL-ON-ERROR': 'true' })).code).toBe(1);
    expect(await go({ 'INPUT_FAIL-ON-ERROR': 'true', INPUT_FILES: 'README.md' })).toMatchObject({ code: 0, blocks: 1, errors: 0 });
    expect(await go({ INPUT_FILES: 'docs/**' })).toMatchObject({ blocks: 3, errors: 2 });
  });

  it('skips the comment when the token may not write, and still checks', async () => {
    state.writable = false;
    const out = await go({ INPUT_COMMENT: 'true', 'INPUT_FAIL-ON-ERROR': 'false' });
    expect(out).toMatchObject({ code: 0, errors: 1, commented: false });
    expect(out.lines.some((l) => l.startsWith('::notice') && l.includes('No comment'))).toBe(true);
    expect(out.lines.some((l) => l.startsWith('::error file=docs/guide.md,line=13'))).toBe(true);
    state.writable = true;
  });

  it('creates one comment and updates it on the next run', async () => {
    expect((await go({ INPUT_COMMENT: 'true', INPUT_WIDTH: '60' })).commented).toBe(true);
    expect((await go({ INPUT_COMMENT: 'true', INPUT_WIDTH: '80' })).commented).toBe(true);
    expect(state.comments).toHaveLength(1);
    const body = state.comments[0]!.body;
    expect(body).toContain('3 blocks in 2 files, 1 error. Drawn at 80 columns');
    expect(body).toContain('│ Start │');
    expect(body).toContain('error: line 13: unsupported syntax');
  });

  it('leaves a comment someone else wrote with the marker alone: it creates its own and updates that one', async () => {
    const planted = { id: 1, body: `${MARKER}\nplanted by a user`, user: { login: 'someone', type: 'User' } };
    state.comments = [planted];
    const first = await go({ INPUT_COMMENT: 'true', INPUT_WIDTH: '60' });
    expect(first.commented).toBe(true);
    expect(first.lines.some((l) => l.includes('No comment'))).toBe(false);
    expect(state.comments).toHaveLength(2);
    expect(state.comments[0]).toEqual(planted);
    expect(state.comments[1]).toMatchObject({ user: BOT_USER });
    expect(state.comments[1]!.body).toContain('Drawn at 60 columns');

    expect((await go({ INPUT_COMMENT: 'true', INPUT_WIDTH: '80' })).commented).toBe(true);
    expect(state.comments).toHaveLength(2);
    expect(state.comments[0]).toEqual(planted);
    expect(state.comments[1]!.body).toContain('Drawn at 80 columns');
  });

  it('commits one SVG per drawn block to the branch, and nothing on the second run', async () => {
    const before = sh(remote, 'rev-parse', 'topic').trim();
    const first = await go({ INPUT_COMMIT: 'true', 'INPUT_SVG-DIR': 'diagrams' });
    expect(first.committed).toBe(true);
    const after = sh(remote, 'rev-parse', 'topic').trim();
    expect(after).not.toBe(before);
    expect(sh(remote, 'show', '--name-only', '--format=%an <%ae>|%s', 'topic').trim().split('\n')).toEqual([
      'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>|docs: draw Mermaid diagrams as SVG',
      '',
      'diagrams/README.1.svg',
      'docs/diagrams/guide.1.svg',
    ]);
    expect(readFileSync(join(work, 'diagrams/README.1.svg'), 'utf8')).toMatch(/^<svg /);
    expect(existsSync(join(work, 'docs/diagrams/guide.2.svg'))).toBe(false);

    const second = await go({ INPUT_COMMIT: 'true', 'INPUT_SVG-DIR': 'diagrams' });
    expect(second.committed).toBe(false);
    expect(second.lines).toContain('The SVG files are up to date; nothing to commit.');
    expect(sh(remote, 'rev-parse', 'topic').trim()).toBe(after);
    expect(sh(work, 'status', '--porcelain').trim()).toBe('');
  });

  it('does not commit on a detached checkout or for a pull request from a fork', async () => {
    const head = sh(remote, 'rev-parse', 'topic').trim();
    writeFileSync(join(work, 'README.md'), ['```mermaid', 'flowchart LR', '  A[Start] --> B[Changed]', '```', ''].join('\n'));
    sh(work, 'checkout', '-q', '--detach');
    const detached = await go({ INPUT_COMMIT: 'true', INPUT_FILES: 'README.md' });
    expect(detached.committed).toBe(false);
    expect(detached.lines.some((l) => l.startsWith('::warning') && l.includes('check out the branch'))).toBe(true);
    sh(work, 'checkout', '-q', 'topic');

    writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 7, head: { ref: 'topic', sha: 'abc', repo: { full_name: 'fork/r' } } } }));
    const fork = await go({ INPUT_COMMIT: 'true', INPUT_FILES: 'README.md' });
    expect(fork.committed).toBe(false);
    expect(fork.lines.some((l) => l.startsWith('::notice') && l.includes('fork'))).toBe(true);
    expect(sh(remote, 'rev-parse', 'topic').trim()).toBe(head);
  });
});

describe('the GitHub client', () => {
  it('finds the comments that hold the marker, those written by a bot first', async () => {
    const comments = [
      { id: 1, body: 'hello', user: { login: 'a', type: 'User' } },
      { id: 2, body: `${MARKER} planted`, user: { login: 'someone', type: 'User' } },
      { id: 3, body: `${MARKER} drawn`, user: { login: 'github-actions[bot]', type: 'Bot' } },
      { id: 4, body: null, user: null },
    ];
    const fetch = async (url: string) => {
      expect(url).toContain('/repos/o/r/issues/7/comments');
      return { ok: true, status: 200, json: async () => comments };
    };
    const found: { id: number }[] = await github({ token: 't', apiUrl: 'https://api.example.test', fetch }).findComments('o/r', 7, MARKER);
    expect(found.map((c) => c.id)).toEqual([3, 2]);
  });
});

describe('a run over names and comments an author controls', () => {
  const roots: string[] = [];
  afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
  const FLOW = (label: string): string => ['```mermaid', 'flowchart LR', `  A[${label}] --> B`, '```', ''].join('\n');
  /** A folder with `files`; a name the platform refuses is left out. Returns the folder and the names written. */
  const folder = (files: Record<string, string>): { cwd: string; names: string[] } => {
    const cwd = mkdtempSync(join(tmpdir(), 'ursula-action-names-'));
    roots.push(cwd);
    const names = Object.entries(files).flatMap(([name, content]) => {
      try {
        mkdirSync(join(cwd, name, '..'), { recursive: true });
        writeFileSync(join(cwd, name), content);
        return [name];
      } catch {
        return [];
      }
    });
    return { cwd, names };
  };
  /** git that tracks `names` on `branch` and accepts every commit, so a run needs no repository. */
  const fakeGit = (names: string[], branch: string) => ({
    tracked: () => names,
    branch: () => branch,
    stage: () => ({ ok: true, stdout: '', stderr: '', changed: true }),
    commit: () => ({ ok: true, stdout: '', stderr: '' }),
    push: () => ({ ok: true, stdout: '', stderr: '' }),
  });
  const noApi = {
    pullFiles: async () => [],
    compareFiles: async () => [],
    findComments: async () => [],
    createComment: async () => undefined,
    updateComment: async () => undefined,
  };
  // The only lines that may start a workflow command: the annotations the action writes itself.
  const OWN = /^::(error|warning|notice) (file=[^:\r\n]*,line=\d+,)?title=(Mermaid error|Mermaid block not drawn|SVG not written|ursula-diagram)::/;

  it('prints no line that the runner would read as a command of the author', async () => {
    const { cwd, names } = folder({
      '::warning title=FAKE::x.md': FLOW('One'),
      'a\n::stop-commands::t.md': FLOW('Two'),
      'b ##[error]c.md': FLOW('Three'),
      '::error::bad.md': '```mermaid\nflowchart LR\n  A --x> B[\n```\n',
    });
    expect(names).toContain('::warning title=FAKE::x.md');
    const lines: string[] = [];
    const env = { GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_NAME: 'push', INPUT_COMMIT: 'true' };
    const result = await run({ env, cwd, api: noApi, git: fakeGit(names, '::warning title=FAKE::topic\n::add-mask::x'), draw, print: (l: string) => lines.push(l) });
    expect(result).toMatchObject({ blocks: names.length, errors: 1, committed: true });
    expect(lines.filter((l) => l.startsWith('wrote '))).toHaveLength(names.length - 1);
    expect(lines.some((l) => l.startsWith('Committed '))).toBe(true);
    for (const l of lines) {
      expect(l).not.toMatch(/[\r\n]/);
      expect(l).not.toContain('##[');
      if (/^\s*::/.test(l)) expect(l).toMatch(OWN);
    }
    expect(lines.filter((l) => l.includes('FAKE') && /^\s*::/.test(l))).toEqual([]);
  });

  it('does not let a second file write over the SVG of the first: it warns with both names', async () => {
    const { cwd, names } = folder({ 'docs/a.md': FLOW('FromMd'), 'docs/a.mdx': FLOW('FromMdx') });
    const lines: string[] = [];
    const staged: string[][] = [];
    const fake = { ...fakeGit(names, 'main'), stage: (paths: string[]) => (staged.push(paths), { ok: true, stdout: '', stderr: '', changed: true }) };
    const env = { GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_NAME: 'push', INPUT_COMMIT: 'true' };
    await run({ env, cwd, api: noApi, git: fake, draw, print: (l: string) => lines.push(l) });
    expect(readFileSync(join(cwd, 'docs/a.1.svg'), 'utf8')).toContain('FromMd<');
    expect(lines.filter((l) => l.startsWith('wrote '))).toEqual(['wrote docs/a.1.svg']);
    expect(staged).toEqual([['docs/a.1.svg']]);
    const warnings = lines.filter((l) => l.startsWith('::warning'));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^::warning file=docs\/a\.mdx,line=1,title=SVG not written::/);
    expect(warnings[0]).toContain('docs/a.1.svg');
    expect(warnings[0]).toContain('docs/a.md');
  });

  it('links a file whose name holds # or ? so that the address still names the file', async () => {
    const { cwd, names } = folder({ 'docs/q#1?.md': FLOW('One'), 'docs/한 글.md': FLOW('Two') });
    const eventPath = join(cwd, 'event.json');
    writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 7, head: { ref: 'topic', sha: 'abc', repo: { full_name: 'o/r' } } } }));
    const bodies: string[] = [];
    const api = { ...noApi, pullFiles: async () => names, createComment: async (_r: string, _n: number, body: string) => void bodies.push(body) };
    const env = { GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: eventPath, INPUT_COMMENT: 'true' };
    await run({ env, cwd, api, git: fakeGit(names, 'topic'), draw, print: () => undefined });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain('(https://github.com/o/r/blob/abc/docs/q%231%3F.md#L1)');
    expect(bodies[0]).toContain(`(https://github.com/o/r/blob/abc/docs/${encodeURIComponent('한 글.md')}#L1)`);
  });
});
