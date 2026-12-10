import { COLORS } from '../render/colors.ts';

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
const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)`;
/** `rgb(1, 2, 3)`, `rgb(1 2 3 / 50%)`, `rgba(1, 2, 3, .5)` and the same for `hsl`. */
const FUNCTION = new RegExp(String.raw`^(rgb|hsl)a?\(\s*(${NUMBER})(%|deg)?\s*[,\s]\s*(${NUMBER})(%)?\s*[,\s]\s*(${NUMBER})(%)?\s*(?:[,/]\s*(${NUMBER})(%)?\s*)?\)$`);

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

/**
 * The colour a style value names: a hex colour, a CSS colour name, or `rgb()`, `rgba()`, `hsl()` or `hsla()` with
 * plain numbers. Undefined for anything else, `none` and `transparent` included: only what is read here is ever
 * written into a drawing.
 */
export function readColour(value: string): Rgba | undefined {
  const text = value.trim().toLowerCase();
  if (HEX.test(text)) return hexColour(text.slice(1));
  const named = NAMED.get(text);
  if (named !== undefined) return hexColour(named);
  const m = FUNCTION.exec(text);
  if (m === null) return undefined;
  const alpha = m[8] === undefined ? 1 : clamp(Number(m[8]) / (m[9] === '%' ? 100 : 1), 1);
  if (m[1] === 'hsl') {
    if (m[5] !== '%' || m[7] !== '%') return undefined;
    return hslColour(Number(m[2]), clamp(Number(m[4]) / 100, 1), clamp(Number(m[6]) / 100, 1), alpha);
  }
  if (m[3] === 'deg') return undefined;
  const channel = (n: string | undefined, percent: string | undefined): number => Math.round(clamp(percent === '%' ? (Number(n) * 255) / 100 : Number(n), 255));
  return { r: channel(m[2], m[3]), g: channel(m[4], m[5]), b: channel(m[6], m[7]), a: alpha };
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

const pair = (name: string): [Rgba, Rgba] => {
  const [light, dark] = COLORS[name] as readonly [string, string];
  return [readColour(light) as Rgba, readColour(dark) as Rgba];
};

/**
 * The colour of a text that stands on `fill`, when the author gave none: of the light and the dark text colour of a
 * drawing, the one with the higher contrast against the fill. A fill of a middle lightness leaves both under
 * `READABLE`; black or white then takes their place, and one of the two always reaches it. A fill that lets the page
 * show through is judged on the page of the light scheme and of the dark one, by the lower of the two contrasts.
 * Undefined when the text colours a drawing already has are readable in both schemes, each in its own.
 */
export function readableOn(fill: Rgba): string | undefined {
  const [surfaceLight, surfaceDark] = pair('surface');
  const [fgLight, fgDark] = pair('fg');
  const faces = [over(fill, surfaceLight), over(fill, surfaceDark)] as const;
  if (fill.a < 1 && contrast(fgLight, faces[0]) >= READABLE && contrast(fgDark, faces[1]) >= READABLE) return undefined;
  const least = (text: Rgba): number => Math.min(contrast(text, faces[0]), contrast(text, faces[1]));
  const best = (names: readonly string[]): string => names.reduce((a, b) => (least(readColour(b) as Rgba) > least(readColour(a) as Rgba) ? b : a));
  const own = best([COLORS['fg']?.[0] ?? '#000000', COLORS['fg']?.[1] ?? '#ffffff']);
  return least(readColour(own) as Rgba) >= READABLE ? own : best(['#000000', '#ffffff']);
}

/**
 * Whether a text in `colour` reads on a band of a box (the head of a class, of a table) in the light scheme and in
 * the dark one: the band keeps its own colour in each, so a colour of the source must reach `READABLE` on both.
 */
export function readsOnBand(colour: Rgba): boolean {
  return pair('lane').every((band) => contrast(over(colour, band), band) >= READABLE);
}
