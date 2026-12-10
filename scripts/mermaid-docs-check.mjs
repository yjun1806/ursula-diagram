// Draws the examples of the Mermaid syntax documentation with the command built from this checkout, and opens one issue
// (or replaces the body of the open one) that lists those that do not draw. The Mermaid Docs workflow runs it weekly:
//
//   node scripts/mermaid-docs-check.mjs --docs <folder of the .md files> --sha <commit of the docs> [--dry-run]
//
// The functions above `main` take text and a drawing function and touch neither the network nor GitHub, so
// test/mermaid-docs-check.test.ts feeds them Markdown and a fake drawing function. `main` is the edge: it reads the
// files, runs the command, and calls `gh` with GITHUB_TOKEN.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SKIP_FILE = join(ROOT, 'scripts', 'mermaid-docs-skip.json');
export const LABEL = 'mermaid-docs';
export const TITLE = 'Examples in the Mermaid docs that ursula does not draw';
const DOCS_URL = 'https://github.com/mermaid-js/mermaid/blob';
export const DOCS_PATH = 'packages/docs/syntax';
const MIN_EXAMPLES = 100;
const EXAMPLE_LANGS = new Set(['mermaid', 'mermaid-example']);
const BODY_LIMIT = 60000;
const SHOWN_LINES = 30;

const clean = (text) => text.replace(/\r\n?/g, '\n').trim();

/** A short stable name of an example's text, used by the skip list. */
export function fingerprint(text) {
  return createHash('sha256').update(clean(text)).digest('hex').slice(0, 12);
}

/**
 * The diagram type an example starts with: its first word after the front matter and the `%%` comments and
 * directives. Empty text gives `unknown`.
 */
export function diagramType(text) {
  const lines = clean(text).split('\n');
  let i = 0;
  if (lines[0]?.trim() === '---') {
    i = lines.findIndex((line, n) => n > 0 && line.trim() === '---') + 1;
    if (i === 0) return 'unknown';
  }
  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '') continue;
    if (line.startsWith('%%{') && !line.includes('}%%')) {
      while (i < lines.length && !lines[i].includes('}%%')) i++;
      continue;
    }
    if (line.startsWith('%%')) continue;
    return /^[^\s:{]+/.exec(line)?.[0] ?? 'unknown';
  }
  return 'unknown';
}

/**
 * The examples of one documentation file: the body of every ```mermaid and ```mermaid-example fence, in order, once
 * per distinct text. Fences of other languages (`md`, `zenuml` fragments, shell, output) are not examples. A fence
 * closes at a line of at least as many backticks as opened it, so a longer fence can show a shorter one.
 */
export function extractExamples(markdown, file) {
  const found = [];
  const seen = new Set();
  let open = null;
  for (const [n, line] of markdown.replace(/\r\n?/g, '\n').split('\n').entries()) {
    if (!open) {
      const m = /^(\s*)(`{3,})\s*([^\s`]*)/.exec(line);
      if (m) open = { indent: m[1].length, ticks: m[2].length, lang: m[3], line: n + 1, body: [] };
      continue;
    }
    const close = /^\s*(`{3,})\s*$/.exec(line);
    if (close && close[1].length >= open.ticks) {
      const text = clean(open.body.join('\n'));
      if (EXAMPLE_LANGS.has(open.lang) && text !== '' && !seen.has(text)) {
        seen.add(text);
        found.push({ file, line: open.line, type: diagramType(text), text });
      }
      open = null;
    } else {
      open.body.push(line.slice(0, open.indent).trim() === '' ? line.slice(open.indent) : line);
    }
  }
  return found;
}

/**
 * Stops the run when there are too few examples to be the syntax docs, for instance when Mermaid moved the folder:
 * a check that finds nothing must fail loudly, not pass.
 */
export function ensureExamples(examples, docs) {
  if (examples.length < MIN_EXAMPLES) {
    throw new Error(
      `found ${examples.length} examples in ${docs}, fewer than ${MIN_EXAMPLES}: did Mermaid move its syntax docs ` +
        `from ${DOCS_PATH}? Update the folder in .github/workflows/mermaid-docs.yml and DOCS_PATH in this script.`,
    );
  }
}

/** The first line of an error message that is not empty, cut to a readable length. */
export function firstLine(message) {
  const line = String(message ?? '').split('\n').map((l) => l.trim()).find((l) => l !== '') ?? 'no message';
  return line.length > 200 ? `${line.slice(0, 197)}...` : line;
}

/**
 * Draws every example with `draw(text)`, which returns `{ ok: true }` or `{ ok: false, error }`, and sorts them out
 * against the skip list (entries `{ file, hash, reason }`, `hash` from `fingerprint`):
 * - `failures`: examples that do not draw and are not on the list;
 * - `nowDraw`: examples on the list that draw now, so the list can shrink;
 * - `stale`: list entries that match no example, so the list can lose them.
 */
export function checkExamples(examples, draw, skip = []) {
  const entry = new Map(skip.map((s) => [`${s.file}#${s.hash}`, s]));
  const used = new Set();
  const failures = [];
  const nowDraw = [];
  let drawn = 0;
  let skipped = 0;
  for (const example of examples) {
    const key = `${example.file}#${fingerprint(example.text)}`;
    const listed = entry.get(key);
    if (listed) used.add(key);
    const result = draw(example.text);
    if (listed) {
      if (result.ok) nowDraw.push({ ...example, reason: listed.reason });
      else skipped += 1;
    } else if (result.ok) drawn += 1;
    else failures.push({ ...example, error: firstLine(result.error) });
  }
  const stale = skip.filter((s) => !used.has(`${s.file}#${s.hash}`));
  return { total: examples.length, drawn, skipped, failures, nowDraw, stale };
}

const fence = (text) => {
  const lines = text.split('\n');
  const shown = lines.slice(0, SHOWN_LINES).join('\n');
  return `\`\`\`\`text\n${shown}${lines.length > SHOWN_LINES ? `\n... ${lines.length - SHOWN_LINES} more lines` : ''}\n\`\`\`\``;
};

const where = (sha, e) => `[${e.file}:${e.line}](${DOCS_URL}/${sha}/${DOCS_PATH}/${e.file}#L${e.line})`;

/**
 * The issue body for a result with failures or examples that draw now; `sha` is the commit of the docs. It stays under
 * the size GitHub accepts: past the budget, rows and example texts give way to a count of what is left out.
 */
export function issueBody(result, sha) {
  const { failures, nowDraw, stale, total, drawn, skipped } = result;
  const head = [
    `The weekly check drew ${total} examples of the Mermaid syntax documentation (\`develop\` at \`${sha.slice(0, 9)}\`): ` +
      `${drawn} draw, ${skipped} are on the skip list, ${failures.length} do not draw.`,
    '',
  ];
  const tail = [];
  if (nowDraw.length > 0) {
    tail.push(
      `## Skipped examples that draw now (${nowDraw.length})`,
      '',
      'Remove these from `scripts/mermaid-docs-skip.json`.',
      '',
    );
    for (const n of nowDraw) tail.push(`- ${where(sha, n)} (\`${n.type}\`), skipped because: ${n.reason}`);
    tail.push('');
  }
  if (stale.length > 0) {
    tail.push(
      `## Skip list entries that match no example (${stale.length})`,
      '',
      'The docs text changed or was removed. Update or remove these in `scripts/mermaid-docs-skip.json`.',
      '',
    );
    for (const s of stale) tail.push(`- \`${s.file}\` \`${s.hash}\`: ${s.reason}`);
    tail.push('');
  }
  tail.push(
    '---',
    '',
    'Opened by the Mermaid Docs workflow. The workflow replaces this body on each run while this issue is open and ' +
      'never closes it; close it with the pull request that fixes the gap.',
  );

  const middle = [];
  let size = [...head, ...tail].join('\n').length;
  const fits = (text) => {
    if (size + text.length + 1 > BODY_LIMIT) return false;
    size += text.length + 1;
    return true;
  };
  if (failures.length > 0) {
    const heading = `## Examples that do not draw (${failures.length})`;
    middle.push(heading, '', '| Docs file | Diagram type | Error |', '| --- | --- | --- |');
    size += middle.join('\n').length;
    let rows = 0;
    for (const f of failures) {
      // The error quotes the docs text: as code, an `@name` in it notifies no one.
      const row = `| ${where(sha, f)} | \`${f.type}\` | \`${f.error.replace(/\|/g, '\\|').replace(/`/g, "'")}\` |`;
      // Keep room for the example texts of the first few failures.
      if (rows >= 100 || !fits(row)) break;
      middle.push(row);
      rows += 1;
    }
    if (rows < failures.length) {
      middle.push('', `... and ${failures.length - rows} more; run the check locally to list them all.`);
    }
    middle.push('');
    for (const f of failures.slice(0, rows)) {
      const text = `<details><summary>${f.file}:${f.line} (${f.type})</summary>\n\n${fence(f.text)}\n\n</details>\n`;
      if (!fits(text)) break;
      middle.push(text);
    }
  }
  return [...head, ...middle, ...tail].join('\n');
}

/** The skip list file: `{ file, hash, preview, reason }` entries, each with the reason it is skipped. */
export function parseSkipList(json) {
  const list = JSON.parse(json);
  if (!Array.isArray(list)) throw new Error('the skip list must be an array');
  for (const [i, s] of list.entries()) {
    for (const key of ['file', 'hash', 'reason']) {
      if (typeof s[key] !== 'string' || s[key] === '') throw new Error(`skip list entry ${i} has no "${key}"`);
    }
  }
  return list;
}

// ---- the edge: files, the command, GitHub ----

/** Draws `text` with the built command, in the default format; it draws when the exit code is 0. */
function drawWithCommand(command) {
  return (text) => {
    const run = spawnSync(process.execPath, [command], {
      input: text,
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 256 * 1024 * 1024,
    });
    if (run.error) return { ok: false, error: `the command did not finish: ${run.error.message}` };
    if (run.status === 0) return { ok: true };
    return { ok: false, error: run.stderr || `exit code ${run.status}` };
  };
}

function gh(args, repo) {
  const full = repo ? [...args, '--repo', repo] : args;
  return execFileSync('gh', full, { encoding: 'utf8' }).trim();
}

/** Opens the issue, or replaces the body of the open one found by its label. Returns what it did. */
function publish(body, repo) {
  const folder = mkdtempSync(join(tmpdir(), 'mermaid-docs-'));
  const bodyFile = join(folder, 'body.md');
  try {
    writeFileSync(bodyFile, body);
    const open = JSON.parse(gh(['issue', 'list', '--label', LABEL, '--state', 'open', '--json', 'number', '--limit', '1'], repo));
    if (open.length > 0) {
      gh(['issue', 'edit', String(open[0].number), '--body-file', bodyFile], repo);
      return `updated issue #${open[0].number}`;
    }
    gh(['label', 'create', LABEL, '--description', 'An example in the Mermaid docs does not draw', '--force'], repo);
    const url = gh(['issue', 'create', '--title', TITLE, '--label', LABEL, '--body-file', bodyFile], repo);
    return `opened ${url}`;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function option(argv, name) {
  const i = argv.indexOf(name);
  return i === -1 ? undefined : argv[i + 1];
}

export function main(argv) {
  const docs = option(argv, '--docs');
  const sha = option(argv, '--sha');
  if (!docs || !sha) throw new Error('usage: mermaid-docs-check.mjs --docs <folder> --sha <commit> [--dry-run]');
  const command = option(argv, '--command') ?? join(ROOT, 'skills', 'ursula', 'scripts', 'ursula.mjs');
  const dryRun = argv.includes('--dry-run');
  const skip = parseSkipList(readFileSync(option(argv, '--skip') ?? SKIP_FILE, 'utf8'));

  let files;
  try {
    files = readdirSync(docs);
  } catch {
    throw new Error(`cannot read ${docs}: did Mermaid move its syntax docs from ${DOCS_PATH}?`);
  }
  const examples = files
    .filter((f) => f.endsWith('.md'))
    .sort()
    .flatMap((f) => extractExamples(readFileSync(join(docs, f), 'utf8'), f));
  ensureExamples(examples, docs);
  const result = checkExamples(examples, drawWithCommand(command), skip);
  console.log(
    `${result.total} examples: ${result.drawn} draw, ${result.skipped} skipped, ${result.failures.length} fail, ` +
      `${result.nowDraw.length} skipped but draw now, ${result.stale.length} stale skip entries`,
  );
  for (const f of result.failures) console.log(`  fail  ${f.file}:${f.line} (${f.type}) ${f.error}`);
  for (const n of result.nowDraw) console.log(`  draws ${n.file}:${n.line} (${n.type}) was skipped: ${n.reason}`);
  for (const s of result.stale) console.log(`  stale ${s.file} ${s.hash}: ${s.reason}`);

  if (result.failures.length === 0 && result.nowDraw.length === 0) {
    console.log('Everything draws. Nothing to report.');
    return;
  }
  const body = issueBody(result, sha);
  if (dryRun) {
    console.log(`\n--- the issue this run would open or update: "${TITLE}" (label ${LABEL}) ---\n\n${body}`);
    return;
  }
  console.log(publish(body, process.env.GITHUB_REPOSITORY));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
