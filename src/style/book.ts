import type { Graph, GraphEdge, Paint, StyleNote, Styles } from '../types.ts';
import { canonicalColour } from './colour.ts';

/** The class Mermaid gives every node that has no class of its own. */
const DEFAULT = 'default';

/** Shapes that are marks, not boxes: the dots and bars of a state diagram take no style. */
const MARKS: ReadonlySet<string> = new Set(['start-dot', 'end-dot', 'bar']);

const quote = (text: string): string => `'${text}'`;

const LENGTH = /^(\d+\.?\d*|\.\d+)(?:px)?$/;

/** A colour as it is written into a drawing: the colour the reader found in its one written form, or `none`. */
function colourValue(value: string, allowNone: boolean): string | undefined {
  const text = value.trim().toLowerCase();
  if (text === 'none' || text === 'transparent') return allowNone ? 'none' : undefined;
  return canonicalColour(text);
}

/** Dash lengths as `5 4`: plain numbers, with or without `px`, between spaces or commas. */
function dashValue(value: string): string | undefined {
  const text = value.trim().toLowerCase();
  if (text === 'none' || text === '0') return 'none';
  const parts = text.split(/[\s,]+/).filter((p) => p !== '');
  const lengths = parts.map((p) => LENGTH.exec(p)?.[1]);
  if (parts.length === 0 || parts.length > 8 || lengths.some((l) => l === undefined)) return undefined;
  return lengths.map((l) => String(Number(l))).join(' ');
}

function boldValue(value: string): boolean | undefined {
  const text = value.trim().toLowerCase();
  if (text === 'bold' || text === 'bolder') return true;
  if (text === 'normal' || text === 'lighter') return false;
  return /^[1-9]00$/.test(text) ? Number(text) >= 600 : undefined;
}

/** The widest outline or line a style may ask for, in pixels. */
const WIDEST = 24;

/**
 * Reads `fill:#f9f,stroke:#333,stroke-width:4px`: the six properties a drawing applies, each with a value of its own
 * kind. Everything else, and a value of another kind, is named in `dropped`. A piece without a property name belongs
 * to the value before it, so that `stroke-dasharray: 9,5` and `rgb(1,2,3)` stay whole.
 */
export function readDeclarations(body: string): { paint: Paint; dropped: string[] } {
  const pieces = body.replace(/;\s*$/, '').split(',');
  const pairs: Array<[string, string]> = [];
  const dropped: string[] = [];
  for (const piece of pieces) {
    const m = /^\s*([A-Za-z-]+)\s*:(.*)$/s.exec(piece);
    const last = pairs[pairs.length - 1];
    if (m !== null) pairs.push([(m[1] as string).toLowerCase(), (m[2] as string).trim()]);
    else if (last !== undefined) last[1] = `${last[1].replace(/\\$/, '')},${piece.trim()}`;
    else if (piece.trim() !== '') dropped.push(`${quote(piece.trim())} is not applied: not a property and a value`);
  }
  let paint: Paint = {};
  for (const [name, value] of pairs) {
    const bad = (kind: string): void => void dropped.push(`${quote(`${name}: ${value}`)} is not applied: not ${kind}`);
    if (name === 'fill' || name === 'stroke' || name === 'color') {
      const colour = colourValue(value, name !== 'color');
      if (colour === undefined) bad('a colour');
      else paint = { ...paint, [name]: colour };
    } else if (name === 'stroke-width') {
      const width = LENGTH.exec(value.trim().toLowerCase())?.[1];
      if (width === undefined) bad('a number of pixels');
      else paint = { ...paint, strokeWidth: Math.min(WIDEST, Number(width)) };
    } else if (name === 'stroke-dasharray') {
      const dash = dashValue(value);
      if (dash === undefined) bad('a list of dash lengths');
      else paint = { ...paint, dash };
    } else if (name === 'font-weight') {
      const bold = boldValue(value);
      if (bold === undefined) bad('a font weight');
      else paint = { ...paint, bold };
    } else dropped.push(`${quote(name)} is not applied`);
  }
  return { paint, dropped };
}

interface Assignment {
  targets: readonly string[];
  classes: readonly string[];
  line: number;
}

interface Direct {
  targets: readonly string[];
  paint: Paint;
  line: number;
}

/** What the style lines of one source say, gathered while it is read and resolved once the graph is known. */
export interface StyleBook {
  /** `classDef a,b fill:#f96`. */
  define(names: string, body: string, line: number): void;
  /** `class A,B name`, and `A:::name`. */
  assign(targets: readonly string[], classes: readonly string[], line: number): void;
  /** `style A,B fill:#f96`. */
  direct(targets: readonly string[], body: string, line: number): void;
  /** `linkStyle 0,1 stroke:red` and `linkStyle default stroke:red`. */
  link(which: string, body: string, line: number): void;
  /** Something about a style that the drawing leaves out. */
  note(line: number, text: string): void;
  /** Whether a style line was read at all. */
  readonly used: boolean;
  /**
   * The styles of `graph`: of its nodes, clusters and lanes by id, and of its edges by index. `edges` is the list
   * `linkStyle` counts in when that is not the list of the graph. Undefined when the source has no style line.
   */
  resolve(graph: Graph, edges?: readonly GraphEdge[]): Styles | undefined;
}

const names = (list: string): string[] =>
  list
    .split(',')
    .map((n) => n.trim().replace(/^"(.*)"$/, '$1'))
    .filter((n) => n !== '');

export function styleBook(): StyleBook {
  const classes = new Map<string, { paint: Paint; line: number }>();
  const assignments: Assignment[] = [];
  const directs: Direct[] = [];
  const links: Array<{ which: string; paint: Paint; line: number }> = [];
  const notes: StyleNote[] = [];
  let used = false;
  const note = (line: number, text: string): void => {
    used = true;
    notes.push({ line, text });
  };
  const read = (body: string, line: number): Paint => {
    used = true;
    const { paint, dropped } = readDeclarations(body);
    for (const text of dropped) note(line, text);
    return paint;
  };
  return {
    define(list, body, line) {
      const paint = read(body, line);
      for (const name of names(list)) classes.set(name, { paint: { ...(classes.get(name)?.paint ?? {}), ...paint }, line });
    },
    assign(targets, classNames, line) {
      used = true;
      assignments.push({ targets, classes: classNames, line });
    },
    direct(targets, body, line) {
      directs.push({ targets, paint: read(body, line), line });
    },
    link(which, body, line) {
      const old = /^interpolate\s+\S+\s*(.*)$/.exec(body);
      if (old !== null) note(line, `${quote('interpolate')} is not applied`);
      links.push({ which, paint: read(old === null ? body : (old[1] as string), line), line });
    },
    note,
    get used() {
      return used;
    },
    resolve(graph, counted = graph.edges) {
      if (!used) return undefined;
      const all = [...notes];
      const boxes = new Map<string, 'box' | 'actor'>();
      for (const n of graph.nodes) if (!MARKS.has(n.shape)) boxes.set(n.id, n.shape === 'actor' ? 'actor' : 'box');
      for (const c of graph.clusters ?? []) boxes.set(c.id, 'box');
      for (const l of graph.lanes) if (l.label !== '') boxes.set(l.id, 'box');
      const edgeIds = new Map<string, number[]>();
      graph.edges.forEach((e, i) => {
        if (e.id !== undefined) edgeIds.set(e.id, [...(edgeIds.get(e.id) ?? []), i]);
      });
      const nodes = new Map<string, Paint>();
      const edges = new Map<number, Paint>();
      /** The line that wrote the fill and the text colour a box ends with. */
      const written = new Map<string, { fill?: number; color?: number }>();
      const wrote = (id: string, paint: Paint, line: number): void => {
        if (paint.fill === undefined && paint.color === undefined) return;
        written.set(id, { ...(written.get(id) ?? {}), ...(paint.fill === undefined ? {} : { fill: line }), ...(paint.color === undefined ? {} : { color: line }) });
      };
      /** What a line takes of a paint: it has no face to fill. */
      const onEdge = (paint: Paint, line: number): Paint => {
        const { fill, ...rest } = paint;
        if (fill !== undefined && fill !== 'none') all.push({ line, text: `${quote('fill')} is not applied to a line` });
        return rest;
      };
      const onBox = (id: string, paint: Paint, line: number): Paint => {
        if (boxes.get(id) !== 'actor' || paint.fill === undefined) return paint;
        const { fill: _fill, ...rest } = paint;
        all.push({ line, text: `${quote('fill')} is not applied to an actor` });
        return rest;
      };
      /** `at` is the line the paint was written on, where that is not the line that names the target. */
      const put = (target: string, paint: Paint, line: number, at = line): void => {
        if (boxes.has(target)) {
          const taken = onBox(target, paint, line);
          nodes.set(target, { ...(nodes.get(target) ?? {}), ...taken });
          wrote(target, taken, at);
        }
        else if (edgeIds.has(target)) for (const i of edgeIds.get(target) ?? []) edges.set(i, { ...(edges.get(i) ?? {}), ...onEdge(paint, line) });
        else all.push({ line, text: `nothing named ${quote(target)} to style` });
      };
      const base = classes.get(DEFAULT);
      if (base !== undefined) for (const n of graph.nodes) if (boxes.has(n.id) && n.shape !== 'note') put(n.id, base.paint, base.line);
      for (const a of assignments) {
        for (const name of a.classes) {
          const found = classes.get(name);
          if (found === undefined) all.push({ line: a.line, text: `class ${quote(name)} is not defined` });
          else for (const target of a.targets) put(target, found.paint, a.line, found.line);
        }
      }
      for (const d of directs) for (const target of d.targets) put(target, d.paint, d.line);
      const place = new Map(graph.edges.map((e, i) => [e, i] as const));
      // As Mermaid reads them: `linkStyle default` is one style and each link has one of its own, the last written of
      // each; the default lies under the link's own, wherever the two lines stand.
      let underAll: Paint | undefined;
      const ownOf = new Map<number, Paint>();
      for (const l of links) {
        const paint = onEdge(l.paint, l.line);
        if (l.which.trim() === DEFAULT) {
          underAll = paint;
          continue;
        }
        for (const n of names(l.which).map(Number)) {
          const edge = Number.isInteger(n) ? counted[n] : undefined;
          const at = edge === undefined ? undefined : place.get(edge);
          if (edge === undefined) all.push({ line: l.line, text: `no link ${Number.isNaN(n) ? quote(l.which.trim()) : n} to style` });
          else if (at !== undefined) ownOf.set(at, paint);
        }
      }
      for (const edge of underAll === undefined ? [] : counted) {
        const at = place.get(edge);
        if (at !== undefined) edges.set(at, { ...(edges.get(at) ?? {}), ...underAll });
      }
      for (const [at, paint] of ownOf) edges.set(at, { ...(edges.get(at) ?? {}), ...paint });
      const filled = <K>(entries: Array<[K, Paint]>): Array<[K, Paint]> => entries.filter(([, p]) => Object.keys(p).length > 0);
      return {
        nodes: Object.fromEntries(filled([...nodes])),
        edges: Object.fromEntries(filled([...edges])),
        notes: all.filter((n, i) => all.findIndex((o) => o.line === n.line && o.text === n.text) === i).sort((a, b) => a.line - b.line),
        ...(written.size === 0 ? {} : { lines: Object.fromEntries(written) }),
      };
    },
  };
}

/** The paint of the node, cluster or lane `id`; undefined when it has none. */
export function paintOf(styles: Styles | undefined, id: string): Paint | undefined {
  return styles !== undefined && Object.hasOwn(styles.nodes, id) ? styles.nodes[id] : undefined;
}

const CLASS_DEF = /^classDef\s+(\S+)\s+(.+)$/s;
const CLASS = /^class\s+(.+?)\s+([\w-]+(?:\s*,\s*[\w-]+)*)$/s;
const STYLE = /^style\s+(\S+(?:\s*,\s*[^\s,:]+)*)\s+(.+)$/s;
const LINK_STYLE = /^linkStyle\s+(default|\d+(?:\s*,\s*\d+)*)\s+(.+)$/s;

/**
 * Reads one statement as `classDef`, `style`, `linkStyle` or, with `classStatement`, `class A,B name` into `book`.
 * False when it is none of them. A statement that starts as one and cannot be read is noted and counts as read.
 */
export function readStyleStatement(book: StyleBook, statement: string, line: number, opts: { classStatement?: boolean; linkStyle?: boolean } = {}): boolean {
  const text = statement.trim().replace(/;\s*$/, '');
  const word = /^(classDef|class|style|linkStyle)(?:\s|$)/.exec(text)?.[1];
  if (word === undefined || (word === 'class' && opts.classStatement !== true) || (word === 'linkStyle' && opts.linkStyle !== true)) return false;
  let m: RegExpExecArray | null;
  if (word === 'classDef' && (m = CLASS_DEF.exec(text)) !== null) book.define(m[1] as string, m[2] as string, line);
  else if (word === 'class' && (m = CLASS.exec(text)) !== null) book.assign(names(m[1] as string), names(m[2] as string), line);
  else if (word === 'style' && (m = STYLE.exec(text)) !== null) book.direct(names(m[1] as string), m[2] as string, line);
  else if (word === 'linkStyle' && (m = LINK_STYLE.exec(text)) !== null) book.link(m[1] as string, m[2] as string, line);
  else book.note(line, `${quote(text)} is not applied: it names no style`);
  return true;
}

/**
 * The styles of a diagram that is not a graph: `ids` are the things a style line can name. The same rules as for a
 * graph hold; `edges` stays empty. Undefined when the source has no style line.
 */
export function resolveBoxes(book: StyleBook, ids: readonly string[]): Styles | undefined {
  return book.resolve({ direction: 'TD', lanes: [], nodes: ids.map((id) => ({ id, title: '', lines: [], shape: 'rect' as const, lane: '' })), edges: [] });
}

const CSS_NAME: Record<string, string> = { fill: 'fill', stroke: 'stroke', strokeWidth: 'stroke-width', dash: 'stroke-dasharray' };

/**
 * What a thing with no outline of its own takes of a paint: the colour and the weight of its text. `dropped` says
 * which of the other properties the paint asked for, as lines of a check; `what` names the thing (`a text`).
 */
export function textOnly(paint: Paint, what: string): { paint: Paint; dropped: string[] } {
  const dropped = Object.keys(CSS_NAME)
    .filter((key) => paint[key as keyof Paint] !== undefined)
    .map((key) => `${quote(CSS_NAME[key] as string)} is not applied to ${what}`);
  return { paint: { ...(paint.color === undefined ? {} : { color: paint.color }), ...(paint.bold === undefined ? {} : { bold: paint.bold }) }, dropped };
}

/** The notes of a diagram in the order of the source, each said once. */
export function orderedNotes(notes: readonly StyleNote[]): StyleNote[] {
  return notes.filter((n, i) => notes.findIndex((o) => o.line === n.line && o.text === n.text) === i).sort((a, b) => a.line - b.line);
}
