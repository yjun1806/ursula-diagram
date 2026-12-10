// The body of the pull request comment: the terminal drawing of every block, and the errors.
import { relocateReport } from './report.mjs';

/** Hidden in the comment, so the next run finds it and updates it instead of adding another. */
export const MARKER = '<!-- ursula-diagram-action -->';

/** GitHub refuses a comment longer than 65536 characters; the body stays under this. */
export const LIMIT = 60000;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** `text` in a code block whose fence is longer than any run of backticks inside it. */
export function codeBlock(text, info = 'text') {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${info}\n${text.replace(/\s+$/, '')}\n${fence}`;
}

/**
 * The comment for `drawn`, the blocks of every file in order: { file, block, text, error, note }. `text` is the
 * terminal drawing, `error` the error report of a block whose text is wrong, `note` why a block has neither.
 * `link(file, line)` gives the address of a line, or null. Sections are left out, with a note saying how many, when
 * the body would pass `limit`.
 */
export function commentBody(drawn, { width, link = () => null, limit = LIMIT }) {
  const files = [...new Set(drawn.map((d) => d.file))];
  const errors = drawn.filter((d) => d.error);
  const where = (d, line) => {
    const href = link(d.file, line);
    return href ? `[\`${d.file}:${line}\`](${href})` : `\`${d.file}:${line}\``;
  };
  const head = [
    MARKER,
    '### Mermaid diagrams',
    '',
    drawn.length === 0
      ? 'No Mermaid block in the Markdown files of this pull request.'
      : `${plural(drawn.length, 'block')} in ${plural(files.length, 'file')}, ${plural(errors.length, 'error')}. ` +
        `Drawn at ${width} columns by [ursula-diagram](https://github.com/yjun1806/ursula-diagram).`,
  ].join('\n');
  const sections = drawn.map((d) => {
    if (d.error) return `**${where(d, d.error.line)}**: error\n\n${codeBlock(relocateReport(d.error.report, d.block.line))}`;
    if (d.text === null) return `**${where(d, d.block.line)}**: not drawn\n\n${codeBlock(d.note ?? '')}`;
    return `**${where(d, d.block.line)}**\n\n${codeBlock(d.text)}`;
  });
  const cut = (n) => `_${plural(n, 'more block')} not shown: the comment would pass GitHub's size limit. Every error is in the annotations of the run._`;
  const kept = [];
  let size = head.length;
  for (const [i, section] of sections.entries()) {
    const rest = sections.length - i - 1;
    // Room for this section and, unless it is the last, for the note that says the rest was cut.
    if (size + 2 + section.length + (rest > 0 ? 2 + cut(rest).length : 0) > limit) break;
    kept.push(section);
    size += 2 + section.length;
  }
  const missing = sections.length - kept.length;
  return [head, ...kept, ...(missing > 0 ? [cut(missing)] : [])].join('\n\n');
}
