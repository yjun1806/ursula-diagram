import { COLORS, colorsOf, paperOf } from '../render/colors.ts';
import type { ColorTable, Pair, PresetName } from '../render/colors.ts';

/** A colour as red, green and blue from 0 to 255, and how opaque it is from 0 to 1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** The named colours of CSS, as `name:rrggbb`. */
const NAMED: ReadonlyMap<string, string> = new Map(
  (
    'aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff ' +
    'blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc ' +
    'crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b ' +
    'darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b ' +
    'darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 ' +
    'dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 ' +
    'gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c ' +
    'lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 ' +
    'lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 ' +
    'lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 ' +
    'mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a ' +
    'mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 ' +
    'oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee ' +
    'palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 ' +
    'red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d ' +
    'silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 ' +
    'thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32'
  )
    .split(' ')
    .map((pair) => pair.split(':') as [string, string]),
);

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
/** A CSS number: `1`, `1.5`, `.5`, `1e2`; never `1.`. */
const N = String.raw`([+-]?(?:\d+\.\d+|\d+|\.\d+)(?:e[+-]?\d+)?)`;
const ALPHA = String.raw`${N}(%)?`;
const HUE = String.raw`${N}(deg|grad|rad|turn)?`;
/** The old notation: commas between the parts, and before the opacity. */
const withCommas = (name: string, parts: readonly string[]): RegExp => new RegExp(String.raw`^${name}a?\(\s*${parts.join(String.raw`\s*,\s*`)}\s*(?:,\s*${ALPHA}\s*)?\)$`);
/** The new notation: spaces between the parts, and a slash before the opacity. */
const withSpaces = (name: string, parts: readonly string[]): RegExp => new RegExp(String.raw`^${name}a?\(\s*${parts.join(String.raw`\s+`)}\s*(?:/\s*${ALPHA}\s*)?\)$`);

/**
 * The notations of `rgb()` and `hsl()` a browser takes (CSS Color 4), each with how its three parts are read: `n` a
 * number, `%` a percentage, `?` either, `h` a hue. With commas the three channels of `rgb()` are all numbers or all
 * percentages and `hsl()` takes percentages; with spaces each part may be either. Nothing mixes commas with spaces.
 */
const FUNCTIONS: ReadonlyArray<{ kind: 'rgb' | 'hsl'; pattern: RegExp }> = [
  { kind: 'rgb', pattern: withCommas('rgb', [`${N}()`, `${N}()`, `${N}()`]) },
  { kind: 'rgb', pattern: withCommas('rgb', [`${N}(%)`, `${N}(%)`, `${N}(%)`]) },
  { kind: 'rgb', pattern: withSpaces('rgb', [`${N}(%)?`, `${N}(%)?`, `${N}(%)?`]) },
  { kind: 'hsl', pattern: withCommas('hsl', [HUE, `${N}(%)`, `${N}(%)`]) },
  { kind: 'hsl', pattern: withSpaces('hsl', [HUE, `${N}(%)?`, `${N}(%)?`]) },
];

/** Degrees in one unit of an angle. */
const DEGREES: Readonly<Record<string, number>> = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };

const clamp = (v: number, most: number): number => Math.min(most, Math.max(0, v));

function hexColour(hex: string): Rgba {
  const digits = hex.length <= 4 ? [...hex].map((d) => d + d).join('') : hex;
  const part = (at: number): number => Number.parseInt(digits.slice(at, at + 2), 16);
  return { r: part(0), g: part(2), b: part(4), a: digits.length === 8 ? part(6) / 255 : 1 };
}

function hslColour(h: number, s: number, l: number, a: number): Rgba {
  const hue = (((h % 360) + 360) % 360) / 30;
  const chroma = s * Math.min(l, 1 - l);
  const channel = (n: number): number => {
    const k = (n + hue) % 12;
    return Math.round(255 * (l - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return { r: channel(0), g: channel(8), b: channel(4), a };
}

/** A number followed by `%`, `deg` and the like, or by nothing: the groups of the patterns above, two by two. */
type Part = readonly [value: number, unit: string | undefined];

function functionColour(text: string): Rgba | undefined {
  for (const { kind, pattern } of FUNCTIONS) {
    const m = pattern.exec(text);
    if (m === null) continue;
    const part = (i: number): Part => [Number(m[1 + i * 2]), m[2 + i * 2] || undefined];
    const [first, second, third] = [part(0), part(1), part(2)];
    const opacity = m[7] === undefined ? 1 : clamp(Number(m[7]) / (m[8] === '%' ? 100 : 1), 1);
    if (kind === 'hsl') return hslColour(first[0] * (DEGREES[first[1] ?? 'deg'] as number), clamp(second[0] / 100, 1), clamp(third[0] / 100, 1), opacity);
    const channel = ([value, unit]: Part): number => Math.round(clamp(unit === '%' ? (value * 255) / 100 : value, 255));
    return { r: channel(first), g: channel(second), b: channel(third), a: opacity };
  }
  return undefined;
}

/**
 * The colour a style value names: a hex colour, a CSS colour name, or `rgb()`, `rgba()`, `hsl()` or `hsla()` in a
 * notation a browser takes. Undefined for anything else, `none`, `transparent` and `currentcolor` included.
 */
export function readColour(value: string): Rgba | undefined {
  const text = value.trim().toLowerCase();
  if (HEX.test(text)) return hexColour(text.slice(1));
  const named = NAMED.get(text);
  return named === undefined ? functionColour(text) : hexColour(named);
}

/** A colour as it is written into a drawing: `#rrggbb`, or `#rrggbbaa` when it lets what is under it show through. */
export function colourText(c: Rgba): string {
  const two = (v: number): string => Math.round(clamp(v, 255)).toString(16).padStart(2, '0');
  const opacity = two(c.a * 255);
  return `#${two(c.r)}${two(c.g)}${two(c.b)}${opacity === 'ff' ? '' : opacity}`;
}

/**
 * The colour `value` names in the one form a drawing writes; undefined when it names none. Only this text reaches a
 * drawing, never the text of the source, so the colour a text was chosen for is the colour a browser paints.
 */
export function canonicalColour(value: string): string | undefined {
  const colour = readColour(value);
  return colour === undefined ? undefined : colourText(colour);
}

/** The relative luminance of a colour (WCAG 2), from 0 (black) to 1 (white); its opacity is not counted. */
export function luminance(c: Rgba): number {
  const linear = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b);
}

/** The contrast ratio of two colours (WCAG 2), from 1 to 21. */
export function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `top` laid over `under`, which is taken as opaque. */
function over(top: Rgba, under: Rgba): Rgba {
  const mix = (t: number, u: number): number => Math.round(t * top.a + u * (1 - top.a));
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

/** The least contrast a text on a fill must reach (WCAG 2 AA for body text). */
export const READABLE = 4.5;

/**
 * Every colour of one drawing by name, each with its light and its dark value: the colours of its preset, with the
 * colours the diagram sets for itself (its theme variables) in both schemes, and the page behind it as `paper`.
 */
export function paletteOf(preset?: PresetName, own: Readonly<Record<string, string>> = {}): ColorTable {
  return { ...colorsOf(preset), paper: paperOf(preset), ...Object.fromEntries(Object.entries(own).map(([name, value]) => [name, [value, value] as const])) };
}

const PLAIN = paletteOf();

/** The faces a drawing may lay under a box: its own face, a band, the tints of a boundary, and its ground. */
const UNDER = ['surface', 'lane', 'tint-outer', 'tint-inner'] as const;

/** The colours `fill` may show over in one scheme of `palette`: the faces of `UNDER` and the ground or, where the drawing paints none, the page. */
function grounds(palette: ColorTable, mode: 0 | 1): Rgba[] {
  const opaque = (name: string): Rgba | undefined => {
    const colour = readColour(palette[name]?.[mode] ?? '');
    return colour?.a === 1 ? colour : undefined;
  };
  return [...UNDER.map(opaque), opaque('bg') ?? opaque('paper')].filter((c) => c !== undefined);
}

/** A text colour of a drawing by name (`fg`), and how opaque the drawing draws it when not fully. */
export interface OwnText {
  name: string;
  opacity?: number;
}

const FG: readonly OwnText[] = [{ name: 'fg' }];

export interface TextChoice {
  /** The colour to write on the text; undefined when the text keeps the colour of the drawing, which follows the scheme. */
  colour: string | undefined;
  /** The least contrast that text has on the fill, over every face the fill may show over. */
  contrast: number;
}

/**
 * The colour of a text that stands on `fill`, when the author gave none.
 *
 * On an opaque fill: of the light and the dark text colour of a drawing, the one with the higher contrast; a fill of
 * a middle lightness leaves both under `READABLE`, and black or white then takes their place, one of which always
 * reaches it.
 *
 * A fill that lets what is under it show is painted as it is written, and a drawing cannot know what it will stand
 * on. It is judged over every face of `palette` a box may stand on, in the light and in the dark scheme. The texts
 * keep the colours of the drawing (`own`: the colours the texts on this fill have, `fg` when not given) where each
 * reads in each scheme on its own faces; otherwise they take the one colour that reads on all of them. Where no
 * colour does, the one with the highest least contrast is kept (which may be the colours of the drawing) and
 * `contrast` says how far under `READABLE` it stays.
 */
export function textOnFill(fill: Rgba, palette: ColorTable = PLAIN, own: readonly OwnText[] = FG): TextChoice {
  const faces = fill.a < 1 ? ([0, 1] as const).map((mode) => grounds(palette, mode).map((ground) => over(fill, ground))) : [[fill], [fill]];
  const least = (text: Rgba, on: readonly Rgba[]): number => Math.min(...on.map((face) => contrast(text, face)));
  const all = faces.flat();
  const fixed = (name: string): TextChoice => ({ colour: name, contrast: least(readColour(name) as Rgba, all) });
  const better = (a: TextChoice, b: TextChoice): TextChoice => (b.contrast > a.contrast ? b : a);
  const usual = (COLORS['fg'] as Pair).map(fixed).reduce(better);
  const plain = ['#000000', '#ffffff'].map(fixed).reduce(better);
  if (fill.a === 1) return usual.contrast >= READABLE ? usual : plain;
  // A text the drawing draws thin shows the face through it.
  const drawn = (text: OwnText, mode: 0 | 1, face: Rgba): number => {
    const colour = readColour((palette[text.name] as Pair)[mode]) as Rgba;
    return contrast(over({ ...colour, a: colour.a * (text.opacity ?? 1) }, face), face);
  };
  const kept: TextChoice = { colour: undefined, contrast: Math.min(...([0, 1] as const).flatMap((mode) => own.flatMap((text) => (faces[mode] as Rgba[]).map((face) => drawn(text, mode, face))))) };
  return [kept, usual, plain].find((choice) => choice.contrast >= READABLE) ?? [kept, usual, plain].reduce(better);
}

/** The colour `textOnFill` writes on a text on `fill`; undefined when the text keeps the colour of the drawing. */
export function readableOn(fill: Rgba, palette: ColorTable = PLAIN, own: readonly OwnText[] = FG): string | undefined {
  return textOnFill(fill, palette, own).colour;
}

/**
 * The least contrast of a text in `colour` on a band of a box (the head of a class, of a table) in `palette`. A
 * drawing serves the light and the dark scheme at once and the band keeps its own colour in each, so both bands
 * count; they are one colour where the diagram sets the face of its boxes itself.
 */
export function contrastOnBand(colour: Rgba, palette: ColorTable = PLAIN): number {
  return Math.min(...(palette['lane'] as Pair).map((value) => readColour(value) as Rgba).map((band) => contrast(over(colour, band), band)));
}

/** Whether a text in `colour` reaches `READABLE` on the band of a box in both schemes of `palette`. */
export function readsOnBand(colour: Rgba, palette: ColorTable = PLAIN): boolean {
  return contrastOnBand(colour, palette) >= READABLE;
}
