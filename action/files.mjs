// Which files are read and where the SVG of a block is written. Paths are relative to the repository, with `/`.
import { posix } from 'node:path';

const MARKDOWN = /\.(md|markdown|mdx)$/i;

/** True for a Markdown file name. */
export const isMarkdown = (path) => MARKDOWN.test(path);

/** The patterns of the `files` input: one per line, blank lines and `#` comments left out. */
export function patterns(input) {
  return (input ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^\.\//, ''))
    .filter((l) => l !== '' && !l.startsWith('#'));
}

/** A glob as a regular expression: `**` crosses folders, `*` and `?` stay inside one. */
export function globToRegExp(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      const slash = glob[i + 2] === '/';
      out += slash ? '(?:.*/)?' : '.*';
      i += slash ? 2 : 1;
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

/** The paths of `all` that a pattern names and no `!pattern` excludes, in the order of `all`. */
export function select(all, globs) {
  const include = globs.filter((g) => !g.startsWith('!')).map(globToRegExp);
  const exclude = globs.filter((g) => g.startsWith('!')).map((g) => globToRegExp(g.slice(1)));
  return all.filter((p) => include.some((r) => r.test(p)) && !exclude.some((r) => r.test(p)));
}

/**
 * Where the SVG of block `index` (from 1) of a Markdown file goes: `<name>.<index>.svg`, in the folder of the
 * Markdown file or in `dir` under it. `docs/guide.md`, block 2, dir `diagrams` gives `docs/diagrams/guide.2.svg`.
 */
export function svgPath(markdown, index, dir = '') {
  const name = posix.basename(markdown).replace(MARKDOWN, '');
  const path = posix.normalize(posix.join(posix.dirname(markdown), dir || '.', `${name}.${index}.svg`));
  if (posix.isAbsolute(dir) || path.startsWith('../')) throw new Error(`svg-dir '${dir}' leaves the repository for ${markdown}`);
  return path;
}

/**
 * Which block owns which SVG path. Two Markdown files can ask for one path: `docs/a.md` and `docs/a.mdx` both give
 * `docs/a.1.svg`, and so do files in two folders with an `svg-dir` that leads out of both. The first block that asks
 * for a path keeps it, drawn or not, so the SVG it had is never replaced by the drawing of another file. Returns
 * { kept, collisions }: `kept` are the drawn blocks with their `path`, `collisions` the drawn blocks whose path
 * belongs to a block of the file `first`.
 */
export function svgTargets(drawn, dir) {
  const owners = new Map();
  const placed = drawn.map((d) => {
    const path = svgPath(d.file, d.block.index, dir);
    if (!owners.has(path)) owners.set(path, d.file);
    return { ...d, path, first: owners.get(path) };
  });
  const mine = (d) => d.first === d.file;
  return {
    kept: placed.filter((d) => d.svg !== null && mine(d)),
    collisions: placed.filter((d) => d.svg !== null && !mine(d)),
  };
}

/**
 * The SVG files to write: one per drawn block that owns its path, left out when the file already holds the same
 * bytes. `read` returns the current content of a path, or null. A second run over unchanged Markdown therefore
 * writes nothing.
 */
export function svgWrites(drawn, dir, read) {
  return svgTargets(drawn, dir)
    .kept.map((d) => ({ path: d.path, content: d.svg }))
    .filter((w) => read(w.path) !== w.content);
}
