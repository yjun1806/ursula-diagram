// Finds the Mermaid code blocks of a Markdown text and where each one starts.
//
// A block opens with three or more backticks or tildes and closes with a line of the same character at least as
// long. Every fenced block is followed to its end, so Mermaid shown inside a longer fence (an example of Markdown,
// say) is not taken for a block of its own. Only what Markdown shows as a code block is read:
// - A fence may be indented up to three columns, counted from the text of the list item it is in; as many are taken
//   off each line of the block. Indented four or more, the lines are an indented code block or the rest of a
//   paragraph, and the fence is text.
// - A fence inside an HTML comment (a line that starts with `<!--`, up to the line that holds `-->`) is not read.
// - Blocks inside block quotes (`> `) are not read.

const OPEN = /^([ \t]*)(`{3,}|~{3,})(.*)$/;
const CLOSE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;
const ITEM = /^([ \t]*)([-+*]|\d{1,9}[.)])([ \t]+|$)/;
const RULE = /^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*$/;
const HEADING = /^[ \t]*#{1,6}([ \t]|$)/;

/** The columns of `space`, a run of spaces and tabs that starts at column `from`; a tab runs to the next multiple of 4. */
function columns(space, from = 0) {
  let at = from;
  for (const c of space) at = c === '\t' ? at + 4 - (at % 4) : at + 1;
  return at - from;
}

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
  // The column where the text of each open list item starts, the outermost first.
  let items = [];
  // The open HTML comment: { base }, the column of the text of the list item it is in.
  let comment = null;
  // True after a line of a paragraph: a less indented line of text then continues it and stays in the list item.
  let paragraph = false;
  // True after a list marker with nothing behind it, until its item gets a line.
  let bare = false;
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
    const blank = line.trim() === '';
    const indent = columns(line.match(/^[ \t]*/)[0]);
    if (comment) {
      // A comment in a list item ends with the item, at the first line left of its text.
      if (blank || indent >= comment.base) {
        if (line.includes('-->')) comment = null;
        continue;
      }
      comment = null;
    }
    if (blank) {
      // A marker alone and then a blank line is an empty list item: what follows is not in it.
      if (bare) items = items.slice(0, -1);
      bare = false;
      paragraph = false;
      continue;
    }
    bare = false;
    // The list items this line is in by its indentation, and the column their text starts at.
    const inside = items.filter((column) => column <= indent);
    const base = inside.at(-1) ?? 0;
    if (indent - base >= 4) {
      // Four or more columns in: more text of the paragraph above, or else indented code. Neither starts a block.
      if (!paragraph) items = inside;
      continue;
    }
    const m = line.match(OPEN);
    // A backtick fence cannot have a backtick in its info string: that line is inline code.
    const fence = m && !(m[2][0] === '`' && m[3].includes('`'));
    const marker = !RULE.test(line) && line.match(ITEM);
    const after = marker ? line.slice(marker[0].length) : '';
    // Inside a paragraph only `-`, `*`, `+` or `1.` with text after it starts a list; `2.` or a bare marker is text.
    const interrupts = paragraph && inside.length === items.length;
    const item = marker && !(interrupts && (after === '' || !/^([-+*]|0*1[.)])$/.test(marker[2]))) ? marker : null;
    const starts = fence || item || HEADING.test(line) || RULE.test(line) || /^[ \t]*(>|<!--)/.test(line);
    // A line left of the text of a list item ends the item, unless it only continues a paragraph of it.
    if (starts || !paragraph) items = inside;
    if (fence) {
      open = { indent: m[1], marker: m[2], info: m[3].trim(), line: i + 1, lines: [] };
      paragraph = false;
      continue;
    }
    // The text of an item starts after the marker and one to four spaces; after more, or none, one column on.
    const end = item ? indent + item[2].length : 0;
    const gap = item ? columns(item[3], end) : 0;
    if (item) items = [...items, after === '' || gap > 4 ? end + 1 : end + gap];
    bare = Boolean(item) && after === '';
    const rest = item ? after : line.trimStart();
    if (rest.startsWith('<!--')) {
      comment = rest.slice(4).includes('-->') ? null : { base: items.at(-1) ?? 0 };
      paragraph = false;
      continue;
    }
    // The text after a marker and five or more spaces is indented code, not a paragraph.
    paragraph = rest !== '' && gap <= 4 && !HEADING.test(line) && !RULE.test(line);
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
