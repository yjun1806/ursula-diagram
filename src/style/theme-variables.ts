import { frontMatterRows, readFrontMatter } from '../front-matter.ts';
import { COLORS } from '../render/colors.ts';
import type { StyleNote } from '../types.ts';
import { readDeclarations } from './book.ts';
import { contrast, readColour, readableOn, READABLE } from './colour.ts';
import type { Rgba } from './colour.ts';

/**
 * The Mermaid theme variables a drawing has a colour for, and the colour variable (`--ursula-<name>`) each sets.
 * `textColor` stands in for `primaryTextColor` when the source gives only that one.
 */
export const THEME_VARIABLES: Readonly<Record<string, string>> = {
  primaryColor: 'surface',
  primaryTextColor: 'fg',
  textColor: 'fg',
  primaryBorderColor: 'border',
  lineColor: 'line',
  background: 'bg',
};

/** Theme variables a kind of diagram reads by itself; the check does not name them as left out. */
const OWN: Readonly<Record<string, RegExp>> = { radar: /^(?:cScale\d+|radar\.curveOpacity)$/ };

export interface ThemeColours {
  /** Colour variables by name (`surface`), each with the one value it has in both colour schemes. */
  colours: Record<string, string>;
  /** The theme variables that were read and not applied, with the line each stands on. */
  notes: StyleNote[];
}

interface Entry {
  /** The name of the variable; a nested one is written with dots (`xyChart.titleColor`). */
  name: string;
  value: unknown;
  line: number;
}

const isMap = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The 1-based line of the row among `rows[from..to]` that writes the key `key`; the first of them when none does. */
function lineOf(rows: readonly string[], from: number, to: number, key: string): number {
  const written = new RegExp(`(?:^|[\\s{,])["']?${key.replace(/[^\w-]/g, '\\$&')}["']?\\s*:`);
  for (let i = from; i <= to; i++) if (written.test(rows[i] ?? '')) return i + 1;
  return from + 1;
}

/** The leaves of a `themeVariables` map, each with the line of its key. */
function leaves(map: Record<string, unknown>, rows: readonly string[], from: number, to: number, prefix = ''): Entry[] {
  return Object.entries(map).flatMap(([key, value]) =>
    isMap(value) && Object.keys(value).length > 0 ? leaves(value, rows, from, to, `${prefix}${key}.`) : [{ name: `${prefix}${key}`, value, line: lineOf(rows, from, to, key) }],
  );
}

/** Reads the body of an `%%{init: ...}%%` directive loosely: single quotes and bare keys are accepted. */
function looseJson(text: string): unknown {
  try {
    return JSON.parse(text.trim().replace(/'/g, '"').replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":'));
  } catch {
    return undefined;
  }
}

/** The theme variables of every `%%{init: ...}%%` directive of the source, in order. */
function fromDirectives(src: string, rows: readonly string[]): Entry[] {
  const found: Entry[] = [];
  for (const m of src.matchAll(/%%\{\s*(?:init|initialize)\s*:\s*([\s\S]*?)\}\s*%%/g)) {
    const from = src.slice(0, m.index).split('\n').length - 1;
    const to = from + m[0].split('\n').length - 1;
    const config = looseJson(m[1] ?? '');
    const vars = isMap(config) ? config['themeVariables'] : undefined;
    if (isMap(vars)) found.push(...leaves(vars, rows, from, to));
  }
  return found;
}

/** The theme variables of the front-matter `config`. */
function fromFrontMatter(src: string, rows: readonly string[]): Entry[] {
  const span = frontMatterRows([...rows]);
  const config = readFrontMatter(src)['config'];
  const vars = isMap(config) ? config['themeVariables'] : undefined;
  return span === undefined || !isMap(vars) ? [] : leaves(vars, rows, span[0], span[1]);
}

const pair = (name: string): [Rgba, Rgba] => (COLORS[name] as readonly [string, string]).map((c) => readColour(c) as Rgba) as [Rgba, Rgba];
const hex = (c: Rgba): string => `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgba, b: Rgba, share: number): Rgba => ({ r: a.r + (b.r - a.r) * share, g: a.g + (b.g - a.g) * share, b: a.b + (b.b - a.b) * share, a: 1 });

/** The strokes and the second text colours of a drawing, which follow the colour scheme. */
const WITH_SCHEME = ['muted', 'faint', 'line', 'border', 'hair'] as const;

/**
 * The colours that follow from a face the source chose. The face is then the same in both schemes, so what stands
 * on it or beside it cannot follow the scheme either. The text takes the colour that reads on the face unless the
 * source gave one. That text decides which scheme the rest is taken from, the light one for a dark text and the dark
 * one for a light text: the ground behind the boxes, the lines, the outlines and the second-line text have its
 * values in both schemes, unless the source names them. The bands and chips of a box become a step away from the
 * face on which the text still reads.
 */
function onFace(surface: string, written: Readonly<Record<string, string>>): Record<string, string> {
  const face = readColour(surface) as Rgba;
  if (face.a < 1) return {};
  const fg = written['fg'] ?? readableOn(face) ?? (COLORS['fg'] as readonly [string, string])[0];
  const text = readColour(fg) as Rgba;
  const grounds = pair('surface');
  const mode = contrast(text, grounds[0]) >= contrast(text, grounds[1]) ? 0 : 1;
  const out: Record<string, string> = { fg, bg: (COLORS['surface'] as readonly [string, string])[mode] };
  for (const name of WITH_SCHEME) out[name] = (COLORS[name] as readonly [string, string])[mode];
  // A second-line text that does not read on the face gives way to the text colour.
  if (contrast(readColour(out['muted'] as string) as Rgba, face) < READABLE) out['muted'] = fg;
  // A band is a step from the face toward the text; on a face where that step costs the text its contrast, a step
  // away from it, and the face itself when neither reads.
  const away: Rgba = contrast(text, { r: 0, g: 0, b: 0, a: 1 }) > contrast(text, { r: 255, g: 255, b: 255, a: 1 }) ? { r: 0, g: 0, b: 0, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
  const band = hex([mix(face, text, 0.08), mix(face, away, 0.08)].find((b) => contrast(text, readColour(hex(b)) as Rgba) >= READABLE) ?? face);
  return { ...out, lane: band, 'chip-fill': band, ...written };
}

/**
 * The theme variables of a source, from its front-matter `config` and its `%%{init}%%` directives (a directive wins),
 * as the colours of a drawing. Only a variable of `THEME_VARIABLES` with a value the colour reader accepts is taken;
 * every other one is noted. `frontEnd` is the kind of diagram, which may read some variables by itself.
 */
export function themeColours(src: string, frontEnd?: string): ThemeColours {
  if (!src.includes('themeVariables')) return { colours: {}, notes: [] };
  const rows = src.split(/\r?\n/);
  const own = frontEnd === undefined ? undefined : OWN[frontEnd];
  const written: Record<string, string> = {};
  const notes: StyleNote[] = [];
  const entries = [...fromFrontMatter(src, rows), ...fromDirectives(src, rows)];
  // `textColor` only where no `primaryTextColor` is written, whatever the order.
  const named = new Set(entries.map((e) => e.name));
  for (const { name, value, line } of entries) {
    const target = Object.hasOwn(THEME_VARIABLES, name) ? THEME_VARIABLES[name] : undefined;
    if (target === undefined) {
      if (own?.test(name) !== true) notes.push({ line, text: `theme variable '${name}' is not applied` });
      continue;
    }
    const colour = typeof value === 'string' ? readDeclarations(`color:${value}`).paint.color : undefined;
    if (colour === undefined) notes.push({ line, text: `theme variable '${name}' is not applied: not a colour` });
    else if (name !== 'textColor' || !named.has('primaryTextColor')) written[target] = colour;
  }
  const colours = written['surface'] === undefined ? written : onFace(written['surface'], written);
  return { colours, notes: notes.filter((n, i) => notes.findIndex((o) => o.line === n.line && o.text === n.text) === i).sort((a, b) => a.line - b.line) };
}

/**
 * An SVG with the colours of the theme variables set on its root, where they hold in the light and the dark scheme
 * and win over a preset. Returned as it is when there are none.
 */
export function withThemeColours(svg: string, colours: Readonly<Record<string, string>>): string {
  const css = Object.entries(colours)
    .map(([name, value]) => `--ursula-${name}:${value}`)
    .join(';');
  return css === '' ? svg : svg.replace(/^<svg /, `<svg style="${css.replace(/[<>&"]/g, '')}" `);
}

/** The colours `withThemeColours` set on the root of an SVG, by name; empty when it set none. */
export function rootColours(svg: string): Record<string, string> {
  const css = /^<svg style="([^"]*)"/.exec(svg)?.[1] ?? '';
  return Object.fromEntries([...css.matchAll(/--ursula-([a-z0-9-]+):([^;]+)/g)].map((m) => [m[1] as string, m[2] as string]));
}
