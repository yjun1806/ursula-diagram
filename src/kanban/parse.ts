import { UrsulaError } from '../types.ts';
import type { Kanban, KanbanCard, KanbanColumn } from './model.ts';

const TICKET_URL = /ticketBaseUrl["']?\s*:\s*(?:"([^"]+)"|'([^']+)')/;
const ITEM = /^(?:([^\s[\]@]*)\s*)?\[(.*?)\]\s*(?:@\{(.*)\})?$/;
const BARE = /^(.*?)\s*(?:@\{(.*)\})?$/;

/** How far a row is indented, as the parser counts it: a space is one, a tab four. */
export function indentOf(raw: string): number {
  let n = 0;
  for (const ch of raw) {
    if (ch === ' ') n += 1;
    else if (ch === '\t') n += 4;
    else break;
  }
  return n;
}

/** Splits `a: 1, b: 'x, y'` at the commas outside quotes. */
function splitPairs(body: string): string[] {
  const parts: string[] = [];
  let quote = '';
  let current = '';
  for (const ch of body) {
    if (quote !== '') {
      if (ch === quote) quote = '';
      current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === ',') {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter((p) => p !== '');
}

function unquote(value: string): string {
  const first = value[0];
  if (value.length >= 2 && (first === '"' || first === "'") && value.endsWith(first)) return value.slice(1, -1);
  return value;
}

function parseMetadata(body: string, line: number): Partial<Pick<KanbanCard, 'ticket' | 'assigned' | 'priority'>> {
  const found: Partial<Pick<KanbanCard, 'ticket' | 'assigned' | 'priority'>> = {};
  for (const pair of splitPairs(body)) {
    const colon = pair.indexOf(':');
    if (colon < 0) throw new UrsulaError(`Metadata entry "${pair}" needs a "key: value" form.`, 'kanban-metadata', line);
    const key = pair.slice(0, colon).trim();
    const value = unquote(pair.slice(colon + 1).trim());
    if (key === 'ticket' || key === 'assigned' || key === 'priority') found[key] = value;
  }
  return found;
}

interface Item {
  id: string;
  title: string;
  meta: Partial<Pick<KanbanCard, 'ticket' | 'assigned' | 'priority'>>;
}

function parseItem(text: string, line: number): Item {
  if (text.startsWith('@{')) throw new UrsulaError('Metadata "@{ … }" stands on a line of its own; write it at the end of the line of its card or column.', 'kanban-metadata-alone', line);
  if (text.includes('@{') && !text.endsWith('}')) throw new UrsulaError('Metadata opened with "@{" is not closed with "}".', 'kanban-metadata', line);
  const withBrackets = ITEM.exec(text);
  const [id, title, meta] = withBrackets
    ? [withBrackets[1] ?? '', withBrackets[2] ?? '', withBrackets[3]]
    : (() => {
        const bare = BARE.exec(text);
        return [bare?.[1] ?? text, bare?.[1] ?? text, bare?.[2]] as const;
      })();
  if (title.trim() === '') throw new UrsulaError('A column or card needs a title.', 'kanban-title', line);
  return { id: id === '' ? title.trim() : id, title: title.trim(), meta: meta === undefined ? {} : parseMetadata(meta, line) };
}

/** What a row of a kanban text is. `skip` is an empty line or a `%%` line. */
export type KanbanRowKind = 'skip' | 'header' | 'column' | 'card';

/**
 * What each row is, by the one rule of the format: the first row with text is the header, the next one is a column
 * and sets the indentation of the columns, and every later row is a column when it is indented no deeper than that
 * and a card when it is deeper. A row is told by its place alone, whatever is written on it.
 */
export function kanbanRowKinds(rows: readonly string[]): KanbanRowKind[] {
  let headerSeen = false;
  let columnIndent: number | undefined;
  return rows.map((raw) => {
    const text = raw.trim();
    if (text === '' || text.startsWith('%%')) return 'skip';
    if (!headerSeen) {
      headerSeen = true;
      return 'header';
    }
    const indent = indentOf(raw);
    columnIndent ??= indent;
    return indent <= columnIndent ? 'column' : 'card';
  });
}

/** `ticketBaseUrl` is the front-matter setting; a `%%{init}%%` directive in the source overrides it. */
export function parseKanban(src: string, ticketBaseUrl?: string): Kanban {
  const rows = src.split(/\r?\n/);
  const kinds = kanbanRowKinds(rows);
  let fromInit: string | undefined;
  const columns: KanbanColumn[] = [];

  rows.forEach((raw, i) => {
    const line = i + 1;
    const text = raw.trim();
    const kind = kinds[i];
    if (kind === 'skip') {
      const m = text.startsWith('%%') ? TICKET_URL.exec(raw) : null;
      if (m) fromInit = m[1] ?? m[2];
      return;
    }
    if (kind === 'header') {
      if (text.split(/\s+/)[0] !== 'kanban') throw new UrsulaError(`Expected "kanban" but found "${text}".`, 'kanban-header', line);
      return;
    }
    const item = parseItem(text, line);
    if (kind === 'column') {
      columns.push({ id: item.id, title: item.title, cards: [], line });
      return;
    }
    const column = columns[columns.length - 1];
    if (column === undefined) throw new UrsulaError('A card needs a column above it.', 'kanban-card', line);
    column.cards.push({ id: item.id, title: item.title, ...item.meta, line });
  });

  if (!kinds.includes('header')) throw new UrsulaError('Expected "kanban" as the first line.', 'kanban-header', 1);
  if (columns.length === 0) throw new UrsulaError('A kanban board needs at least one column.', 'kanban-empty');
  const base = fromInit ?? ticketBaseUrl;
  return { columns, ...(base === undefined ? {} : { ticketBaseUrl: base }) };
}
