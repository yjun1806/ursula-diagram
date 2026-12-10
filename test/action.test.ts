// The GitHub Action in action/: finding the Mermaid blocks of a Markdown file with their lines, placing an error on
// the line of the Markdown file, the pull request comment, the names of the SVG files, and a whole run in a
// throwaway git repository with the bundled command.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript run by the action
import { LIMIT, MARKER, codeBlock, commentBody } from '../action/comment.mjs';
// @ts-expect-error plain JavaScript run by the action
import { draw } from '../action/draw.mjs';
// @ts-expect-error plain JavaScript run by the action
import { fences, markdownLine, mermaidBlocks } from '../action/fences.mjs';
// @ts-expect-error plain JavaScript run by the action
import { globToRegExp, isMarkdown, patterns, select, svgPath, svgWrites } from '../action/files.mjs';
// @ts-expect-error plain JavaScript run by the action
import { git } from '../action/git.mjs';
// @ts-expect-error plain JavaScript run by the action
import { annotation, blockError, parseReport, relocateReport } from '../action/report.mjs';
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
  type Comment = { id: number; body: string };
  type Result = { code: number; blocks: number; errors: number; committed: boolean; commented: boolean };
  const state = { comments: [] as Comment[], writable: true };
  const api = {
    pullFiles: async () => ['README.md', 'docs/guide.md', 'docs/gone.md', 'src/x.ts'],
    compareFiles: async () => [],
    findComment: async (_r: string, _n: number, marker: string) => state.comments.find((c) => c.body.includes(marker)),
    createComment: async (_r: string, _n: number, body: string) => {
      if (!state.writable) throw Object.assign(new Error('POST: 403 Resource not accessible by integration'), { status: 403 });
      state.comments.push({ id: state.comments.length + 1, body });
    },
    updateComment: async (_r: string, id: number, body: string) => {
      state.comments = state.comments.map((c) => (c.id === id ? { id, body } : c));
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
