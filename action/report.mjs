// Reads the error report of the command and turns it into GitHub annotations.
import { markdownLine } from './fences.mjs';

const HEAD = /^error: (?:line (\d+): )?(.*)$/;
const NUMBERED = /^(\s*)(\d+) \|(.*)$/;
const GUTTER = /^\s+\|/;

/**
 * The parts of an error report: { line, message, details }. `line` is the 1-based line inside the diagram text, or
 * null when the report names none; `details` are the lines after the first that are not the quoted source.
 */
export function parseReport(stderr) {
  const lines = stderr.split(/\r?\n/).filter((l) => l.trim() !== '');
  const at = lines.findIndex((l) => HEAD.test(l));
  if (at === -1) return { line: null, message: lines.join('\n') || 'the diagram could not be drawn', details: [] };
  const [, line, message] = lines[at].match(HEAD);
  const details = lines.slice(at + 1).filter((l) => !NUMBERED.test(l) && !GUTTER.test(l));
  return { line: line ? Number(line) : null, message, details };
}

/** The report with its line numbers counted in the Markdown file instead of inside the block. */
export function relocateReport(stderr, fenceLine) {
  let shift = 0;
  return stderr
    .trimEnd()
    .split(/\r?\n/)
    .map((l) => {
      const head = l.match(/^error: line (\d+):(.*)$/);
      if (head) return `error: line ${markdownLine(fenceLine, Number(head[1]))}:${head[2]}`;
      const numbered = l.match(NUMBERED);
      if (numbered) {
        const moved = String(markdownLine(fenceLine, Number(numbered[2])));
        shift = Math.max(0, moved.length - (numbered[1].length + numbered[2].length));
        const pad = ' '.repeat(Math.max(0, numbered[1].length + numbered[2].length - moved.length));
        return `${pad}${moved} |${numbered[3]}`;
      }
      return GUTTER.test(l) ? `${' '.repeat(shift)}${l}` : l;
    })
    .join('\n');
}

const escapeData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

/**
 * A line of the log that is not a workflow command, whatever `text` holds. The runner reads a line as a command when
 * it starts with `::`, also after spaces, or holds `##[` anywhere; a file or branch name could bring either. Line
 * breaks are written as `%0D` and `%0A`, so the text after one cannot start a line of its own.
 */
export function plainLine(text) {
  return String(text)
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A')
    .replace(/#(?=#\[)/g, '# ')
    .replace(/^(\s*):(?=:)/, '$1: ');
}

/** One workflow command that GitHub shows as an annotation: `::error file=…,line=…,title=…::message`. */
export function annotation(level, { file, line, title }, message) {
  const properties = [
    file !== undefined && `file=${escapeProperty(file)}`,
    line !== undefined && `line=${line}`,
    title !== undefined && `title=${escapeProperty(title)}`,
  ].filter(Boolean);
  return `::${level}${properties.length ? ` ${properties.join(',')}` : ''}::${escapeData(message)}`;
}

/** The error of one block as { file, line, message }, the line being the line of the Markdown file. */
export function blockError(file, block, stderr) {
  const { line, message, details } = parseReport(stderr);
  return { file, line: line === null ? block.line : markdownLine(block.line, line), message: [message, ...details].join('\n') };
}
