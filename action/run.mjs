// The action: reads the inputs and the event, draws the Mermaid blocks, then reports, comments and commits.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MARKER, commentBody } from './comment.mjs';
import { mermaidBlocks } from './fences.mjs';
import { isMarkdown, patterns, select, svgTargets, svgWrites } from './files.mjs';
import { BOT } from './git.mjs';
import { annotation, blockError, plainLine } from './report.mjs';

const TITLE = 'Mermaid error';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Every file under `cwd`, for a folder that is not a git checkout. */
function walk(cwd) {
  return readdirSync(cwd, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(cwd.length + 1).split('\\').join('/'))
    .filter((p) => !/(^|\/)(\.git|node_modules)\//.test(p));
}

/**
 * Runs the action once. `env` holds the inputs (`INPUT_*`) and the variables GitHub sets, `cwd` is the checkout,
 * `api` the GitHub client, `git` the git commands, `draw` the command and `print` writes a line of the log. Returns
 * { code, blocks, errors, committed, commented }; `code` is 1 only when `fail-on-error` is on and a block has an error.
 *
 * File names, branch names and the text of the diagrams come from the author of a pull request, and the runner reads
 * workflow commands from the log. So every line goes out through `say` (a plain line) or `annotation`, never `print`
 * alone, and a plain line starts with words of the action.
 */
export async function run({ env, cwd, api, git, draw, print }) {
  const input = (name, fallback = '') => (env[`INPUT_${name.toUpperCase()}`] ?? '').trim() || fallback;
  const flag = (name) => input(name, 'false').toLowerCase() === 'true';
  const say = (text) => print(plainLine(text));
  const notice = (message) => print(annotation('notice', { title: 'ursula-diagram' }, message));
  const warning = (message) => print(annotation('warning', { title: 'ursula-diagram' }, message));

  const repository = env.GITHUB_REPOSITORY ?? '';
  const eventName = env.GITHUB_EVENT_NAME ?? '';
  const event = (() => {
    try {
      return JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
    } catch {
      return {};
    }
  })();
  const pull = eventName.startsWith('pull_request') ? event.pull_request : undefined;
  const width = /^\d+$/.test(input('width')) && Number(input('width')) >= 20 ? Number(input('width')) : 100;
  if (input('width') && String(width) !== input('width')) warning(`width '${input('width')}' is not a number of columns from 20 up; using ${width}.`);

  // 1. Which Markdown files.
  const all = git.tracked() ?? walk(cwd);
  const changed = async () => {
    try {
      if (pull) return await api.pullFiles(repository, pull.number);
      if (eventName === 'push' && event.before && !/^0+$/.test(event.before)) return await api.compareFiles(repository, event.before, event.after);
    } catch (err) {
      warning(`Could not list the changed files (${err.message}); reading every Markdown file instead.`);
    }
    return all;
  };
  const globs = patterns(input('files'));
  const named = globs.length ? select(all, globs).filter((p) => isMarkdown(p) || globs.includes(p)) : (await changed()).filter(isMarkdown);
  const files = named.filter((p) => existsSync(join(cwd, p)));

  // 2. Draw every block: the SVG finds the text errors, the terminal drawing is for the comment.
  const drawn = files.flatMap((file) =>
    mermaidBlocks(readFileSync(join(cwd, file), 'utf8')).map((block) => {
      const svg = draw(block.source, ['--format', 'svg']);
      if (svg.code === 1) return { file, block, svg: null, text: null, error: { ...blockError(file, block, svg.stderr), report: svg.stderr } };
      if (svg.code !== 0) return { file, block, svg: null, text: null, note: svg.stderr.trim() || 'the command did not end' };
      if (!flag('comment')) return { file, block, svg: svg.stdout, text: null };
      const text = draw(block.source, ['--format', 'text', '--width', String(width)]);
      return text.code === 0
        ? { file, block, svg: svg.stdout, text: text.stdout }
        : { file, block, svg: svg.stdout, text: null, note: text.stderr.trim() };
    }),
  );
  const errors = drawn.filter((d) => d.error);
  for (const file of files) {
    const blocks = drawn.filter((d) => d.file === file);
    if (blocks.length > 0) say(`${plural(blocks.length, 'Mermaid block')}, ${plural(blocks.filter((d) => d.error).length, 'error')} in ${file}`);
  }
  for (const d of errors) print(annotation('error', { file: d.file, line: d.error.line, title: TITLE }, d.error.message));
  for (const d of drawn.filter((d) => d.svg === null && !d.error)) {
    print(annotation('warning', { file: d.file, line: d.block.line, title: 'Mermaid block not drawn' }, d.note));
  }

  // 3. One pull request comment, created once and updated after that.
  const commented = await (async () => {
    if (!flag('comment')) return false;
    if (!pull) {
      notice(`No comment: the '${eventName}' event has no pull request.`);
      return false;
    }
    try {
      // Each part of the path on its own: a `#` or `?` in a file name would otherwise end the path of the address.
      const path = (file) => file.split('/').map(encodeURIComponent).join('/');
      const link = (file, line) => `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repository}/blob/${pull.head.sha}/${path(file)}#L${line}`;
      const body = commentBody(drawn, { width, link });
      // Anyone can post a comment that holds the marker. One that GitHub refuses to change is not ours: try the next.
      for (const existing of await api.findComments(repository, pull.number, MARKER)) {
        try {
          await api.updateComment(repository, existing.id, body);
          return true;
        } catch (err) {
          if (err.status !== 403 && err.status !== 404) throw err;
        }
      }
      if (drawn.length === 0) return false;
      await api.createComment(repository, pull.number, body);
      return true;
    } catch (err) {
      // The token of a pull request from a fork is read-only; so is a job without `pull-requests: write`.
      notice(`No comment: the token of this job may not write to the pull request (${err.message}). The check above is complete.`);
      return false;
    }
  })();

  // 4. One SVG per block, committed to the branch when one changed.
  const committed = (() => {
    if (!flag('commit')) return false;
    const message = input('commit-message', 'docs: draw Mermaid diagrams as SVG');
    const head = event.head_commit;
    if (eventName === 'push' && head?.author?.name === BOT.name && (head.message ?? '').split('\n')[0] === message.split('\n')[0]) {
      notice('No commit: this run was started by the commit of an earlier run.');
      return false;
    }
    if (pull && pull.head?.repo?.full_name !== repository) {
      notice('No commit: the pull request comes from a fork, and the token of this job cannot push to it.');
      return false;
    }
    const branch = git.branch();
    if (!branch || (pull && branch !== pull.head.ref)) {
      warning(
        pull
          ? `No commit: check out the branch of the pull request (actions/checkout with ref: \${{ github.head_ref }}), not its merge commit.`
          : 'No commit: no branch is checked out.',
      );
      return false;
    }
    const read = (path) => (existsSync(join(cwd, path)) ? readFileSync(join(cwd, path), 'utf8') : null);
    const dir = input('svg-dir');
    const { kept, collisions } = svgTargets(drawn, dir);
    for (const d of collisions) {
      const message = `Block ${d.block.index} of ${d.file} and block ${d.block.index} of ${d.first} both give ${d.path}. The file holds the drawing of ${d.first}; this block has no SVG. Rename one of the two files.`;
      print(annotation('warning', { file: d.file, line: d.block.line, title: 'SVG not written' }, message));
    }
    for (const write of svgWrites(drawn, dir, read)) {
      mkdirSync(dirname(join(cwd, write.path)), { recursive: true });
      writeFileSync(join(cwd, write.path), write.content);
      say(`wrote ${write.path}`);
    }
    const paths = kept.map((d) => d.path);
    if (paths.length === 0) return false;
    const staged = git.stage(paths);
    if (!staged.ok) {
      warning(`No commit: git add failed (${staged.stderr.trim()}).`);
      return false;
    }
    if (!staged.changed) {
      say('The SVG files are up to date; nothing to commit.');
      return false;
    }
    const commit = git.commit(message, paths);
    const push = commit.ok ? git.push(branch) : commit;
    if (!push.ok) {
      warning(`No commit: ${commit.ok ? 'git push' : 'git commit'} failed (${push.stderr.trim()}). Committing needs 'contents: write'.`);
      return false;
    }
    say(`Committed ${plural(paths.length, 'SVG file')} to ${branch}.`);
    return true;
  })();

  say(`${plural(drawn.length, 'Mermaid block')} in ${plural(files.length, 'Markdown file')}, ${plural(errors.length, 'error')}.`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `blocks=${drawn.length}\nerrors=${errors.length}\ncommitted=${committed}\n`);
  return { code: flag('fail-on-error') && errors.length > 0 ? 1 : 0, blocks: drawn.length, errors: errors.length, committed, commented };
}
