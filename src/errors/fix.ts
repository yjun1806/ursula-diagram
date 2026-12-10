// Fixes the errors that have one reading only: a misspelt header, a misspelt keyword with one suggestion, a flowchart
// `->`, and kanban metadata on a line of its own under its card. Nothing is invented and no line is added or taken away, so line
// numbers stay those of the source.
import { indentOf, kanbanRowKinds } from '../kanban/parse.ts';
import { blankFrontMatter, firstWord, registeredFrontEnds, selectFrontEnd } from '../registry.ts';
import { UrsulaError } from '../types.ts';
import { hintFor } from './hints.ts';
import { leadingWord } from './locate.ts';
import { closest } from './suggest.ts';

/** One change `fixSource` made: on line `line` (from 1), at column `column` (from 1), `from` became `to`. */
export interface SourceFix {
  line: number;
  column?: number;
  from: string;
  to: string;
  reason: string;
  /** The line (from 1) this fix emptied, when it moved the text of that line to line `line`. */
  emptied?: number;
}

export interface FixedSource {
  /** The source with every fix made; the source itself when there was nothing to fix. */
  source: string;
  fixes: SourceFix[];
}

/** The most rounds of fixes one call makes; a round is one fix, or one mistake fixed on every line that makes it. */
export const MOST_FIXES = 5;

interface Edit extends SourceFix {
  column: number;
}

/** What laying out `src` gives: nothing when it draws, else the error. */
function failure(src: string): unknown {
  try {
    selectFrontEnd(src).json(src, 'svg', { quality: 'fast' });
    return undefined;
  } catch (err) {
    return err;
  }
}

const rowsOf = (src: string): string[] => src.split('\n');

function applied(src: string, e: Edit): string {
  const rows = rowsOf(src);
  const row = rows[e.line - 1] ?? '';
  const at = e.column - 1;
  return rows.map((r, i) => (i === e.line - 1 ? `${row.slice(0, at)}${e.to}${row.slice(at + e.from.length)}` : i + 1 === e.emptied ? (r.endsWith('\r') ? '\r' : '') : r)).join('\n');
}

/** The header, when no front-end claims the first word and exactly one header is one or two edits from it. */
function headerFix(src: string): Edit | undefined {
  const word = firstWord(src);
  const headers = registeredFrontEnds().flatMap((f) => f.headers);
  if (word === '' || headers.includes(word)) return undefined;
  const to = closest(word, headers);
  if (to === undefined) return undefined;
  const rows = rowsOf(blankFrontMatter(src));
  const at = rows.findIndex((r) => r.trim() !== '' && !r.trim().startsWith('%%'));
  const column = (rows[at] ?? '').indexOf(word);
  if (at < 0 || column < 0) return undefined;
  return { line: at + 1, column: column + 1, from: word, to, reason: `'${word}' is no diagram type; '${to}' is the only one this close` };
}

const WORD = /[\p{L}\p{N}_@]+(?:-[\p{L}\p{N}_]+)*/uy;

/** How many times `word` stands as a whole word in `src`. */
function uses(src: string, word: string): number {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...src.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_@-])${escaped}(?![\\p{L}\\p{N}_@-])`, 'gu'))].length;
}

/** The word that starts at index `at` of `row`, when one does. */
function wordAt(row: string, at: number): string {
  if (at > 0 && /[\p{L}\p{N}_@-]/u.test(row[at - 1] ?? '')) return '';
  WORD.lastIndex = at;
  return WORD.exec(row)?.[0] ?? '';
}

/**
 * The suggested keyword in place of the word the error points at, or of the first word of its line: when that word is
 * near the suggestion and used nowhere else in the text (a word used twice is likely a name).
 */
function keywordFix(src: string, err: UrsulaError): Edit | undefined {
  const to = err.suggestion;
  if (to === undefined || err.line === undefined) return undefined;
  const row = rowsOf(src)[err.line - 1] ?? '';
  const lead = leadingWord(row);
  const spots = [
    ...(err.column === undefined ? [] : [{ word: wordAt(row, err.column - 1), at: err.column - 1 }]),
    { word: lead, at: row.indexOf(lead) },
  ];
  const spot = spots.find((s) => s.word !== '' && s.at >= 0 && s.word !== to && closest(s.word, [to]) === to && uses(src, s.word) === 1);
  if (spot === undefined) return undefined;
  return { line: err.line, column: spot.at + 1, from: spot.word, to, reason: `'${spot.word}' is no keyword here; '${to}' is the only one this close` };
}

/** The change from `before` to `after`, widened to whole runs of non-space characters. */
function difference(before: string, after: string): { at: number; from: string; to: string } | undefined {
  if (before === after) return undefined;
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let tail = 0;
  while (tail < before.length - start && tail < after.length - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  while (start > 0 && !/\s/.test(before[start - 1] ?? '')) start--;
  while (tail > 0 && !/\s/.test(before[before.length - tail] ?? '')) tail--;
  return { at: start, from: before.slice(start, before.length - tail), to: after.slice(start, after.length - tail) };
}

/** The change the hint table makes to the line, when the table marks it as one with one reading. */
function hintedFix(src: string, err: UrsulaError): Edit | undefined {
  if (err.line === undefined) return undefined;
  const row = rowsOf(src)[err.line - 1] ?? '';
  const found = hintFor(selectFrontEnd(src).name, err.bare, row, err.column);
  if (!found?.autofix || found.example === undefined) return undefined;
  const change = difference(row.trim(), found.example);
  if (change === undefined || change.from === '') return undefined;
  const indent = row.length - row.trimStart().length;
  return { line: err.line, column: indent + change.at + 1, from: change.from, to: change.to, reason: found.hint ?? 'the hint table puts this line right' };
}

/**
 * Kanban: every metadata block that stands on a line of its own, indented under the card above it, moved to the end
 * of that card; its own line is left empty. The same mistake on several lines is one round of fixes.
 *
 * Only that shape has one reading. A block is left where it is, for the error to name, when the line above is a
 * column (a column shows no metadata, so the block would be lost without a word) or the header, when the block is
 * indented no deeper than the card above it (between two cards it may belong to either), and when that card has
 * metadata already.
 */
function metadataFixes(src: string, err: UrsulaError): Edit[] {
  if (err.code !== 'kanban-metadata-alone') return [];
  const rows = rowsOf(blankFrontMatter(src));
  const kinds = kanbanRowKinds(rows);
  const lone = (row: string | undefined): boolean => row !== undefined && /^@\{.*\}$/.test(row.trim());
  const edits: Edit[] = [];
  rows.forEach((row, i) => {
    if (!lone(row)) return;
    let above = i - 1;
    while (above >= 0 && kinds[above] === 'skip') above--;
    const card = rows[above];
    if (card === undefined || kinds[above] !== 'card' || indentOf(row) <= indentOf(card)) return;
    const owner = card.trim();
    if (lone(card) || owner.includes('@{')) return;
    const column = card.indexOf(owner) + 1;
    edits.push({ line: above + 1, column, from: owner, to: `${owner}${row.trim()}`, reason: `the metadata on line ${i + 1} stood on a line of its own; it belongs to the card above it`, emptied: i + 1 });
  });
  return edits;
}

/** A fix holds when the text then draws, or fails somewhere else than at the fix. */
function holds(err: UrsulaError, e: Edit, after: unknown): boolean {
  if (after === undefined) return true;
  if (!(after instanceof UrsulaError)) return false;
  if (after.line === err.line && after.bare === err.bare) return false;
  return !(after.line === e.line && after.column !== undefined && after.column >= e.column && after.column < e.column + e.to.length);
}

/**
 * The source with the errors that have one reading fixed, one at a time, in `MOST_FIXES` rounds at most: a misspelt
 * header, a misspelt keyword with one suggestion, `->` in a flowchart, and kanban metadata on a line of its own under
 * its card (every such line in one round). Each fix is kept only when the text then draws or
 * fails elsewhere. A label, a name or a bracket is never invented and a line is never added or taken away.
 */
export function fixSource(src: string): FixedSource {
  let source = src;
  const fixes: SourceFix[] = [];
  let err = failure(source);
  for (let round = 0; round < MOST_FIXES && err instanceof UrsulaError && !/width$/.test(err.code); round++) {
    const one = headerFix(source) ?? keywordFix(source, err) ?? hintedFix(source, err);
    const edits = one === undefined ? metadataFixes(source, err) : [one];
    const first = edits[0];
    if (first === undefined) break;
    const next = edits.reduce(applied, source);
    const after = failure(next);
    if (!holds(err, first, after)) break;
    source = next;
    fixes.push(...edits);
    err = after;
  }
  return { source, fixes };
}
