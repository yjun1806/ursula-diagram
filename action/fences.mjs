// Finds the Mermaid code blocks of a Markdown text and where each one starts.
//
// A block opens with three or more backticks or tildes and closes with a line of the same character at least as
// long. Every fenced block is followed to its end, so Mermaid shown inside a longer fence (an example of Markdown,
// say) is not taken for a block of its own. Leading spaces are allowed before a fence, which covers blocks inside
// list items; as many are taken off each line of the block. Blocks inside block quotes (`> `) are not read.

const OPEN = /^([ \t]*)(`{3,}|~{3,})(.*)$/;
const CLOSE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;

/** A line of a block without the indentation of its opening fence. */
function unindent(line, indent) {
  let i = 0;
  while (i < indent.length && i < line.length && (line[i] === ' ' || line[i] === '\t')) i++;
  return line.slice(i);
}

/** Every fenced block of `text`: { info, line, lines }, `line` being the 1-based line of the opening fence. */
export function fences(text) {
  const out = [];
  let open = null;
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (open) {
      const close = line.match(CLOSE);
      if (close && close[1][0] === open.marker[0] && close[1].length >= open.marker.length) {
        out.push({ info: open.info, line: open.line, lines: open.lines });
        open = null;
      } else {
        open.lines.push(unindent(line, open.indent));
      }
      continue;
    }
    const m = line.match(OPEN);
    // A backtick fence cannot have a backtick in its info string: that line is inline code.
    if (!m || (m[2][0] === '`' && m[3].includes('`'))) continue;
    open = { indent: m[1], marker: m[2], info: m[3].trim(), line: i + 1, lines: [] };
  }
  // A fence that is never closed runs to the end of the text.
  if (open) out.push({ info: open.info, line: open.line, lines: open.lines });
  return out;
}

/**
 * The Mermaid blocks of a Markdown text, in order: { index, line, source }. `index` counts from 1, `line` is the
 * 1-based line of the opening fence, and `source` is the text between the fences.
 */
export function mermaidBlocks(text) {
  return fences(text)
    .filter((f) => f.info.split(/\s+/)[0].toLowerCase() === 'mermaid')
    .map((f, i) => ({ index: i + 1, line: f.line, source: `${f.lines.join('\n')}\n` }));
}

/** The line of the Markdown file that line `inner` (1-based) of a block is on, for a block whose fence is on `fenceLine`. */
export function markdownLine(fenceLine, inner) {
  return fenceLine + Math.max(1, inner ?? 1);
}
