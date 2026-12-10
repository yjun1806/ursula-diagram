import { UrsulaError } from '../types.ts';
import { closest } from '../errors/suggest.ts';

/** Light and dark value of a colour. */
export type Pair = readonly [string, string];

/** Colours by name, each as its light and dark value. */
export type ColorTable = Record<string, Pair>;

/**
 * Every colour of a drawing. Each is the CSS variable `--ursula-<name>`, read with the value here as its fallback: the
 * first value in the light scheme, the second in the dark one.
 */
export const COLORS: ColorTable = {
  // Text: names and bodies, second lines and labels, and what stands back.
  fg: ['#201f1e', '#efeeec'],
  muted: ['#5b5b59', '#b2b1af'],
  faint: ['#878685', '#757472'],
  // Strokes: a line between boxes, the outline of a box, and a hairline (a zone outline, a rule, a grid line).
  line: ['#565554', '#a5a4a2'],
  border: ['#484846', '#bebdbb'],
  hair: ['#e2e1e0', '#2c2b2a'],
  // Faces: the page and a box, a filled band (a lane, a zone, a head band, a tag), and a label chip or a note.
  surface: ['#fcfcfa', '#171614'],
  lane: ['#efeeed', '#252422'],
  'chip-fill': ['#f1f0ef', '#252422'],
  // The accent: a stroke or a text, the face of a start box, a pale face, and the text on the face of a start box.
  accent: ['#82641c', '#dab975'],
  'start-fill': ['#e5c37a', '#dab975'],
  'accent-tint': ['#f6ecd7', '#372c15'],
  'on-accent': ['#201f1e', '#171614'],
  // The background of a layered drawing, and the panel behind a chart.
  bg: ['transparent', 'transparent'],
  panel: ['none', 'none'],
  // A neutral bar of a chart.
  bar: ['#c8c7c6', '#434241'],
  // The dashed boundaries of a C4 drawing by depth: the outermost and the innermost take a light fill and the one
  // between them the face of the page, so that depth reads without the drawing growing dark. A label chip on such a
  // fill takes a step past it.
  'tint-outer': ['#f4f3f1', '#1e1d1b'],
  'tint-inner': ['#f6f5f3', '#1c1b19'],
  'tint-chip': ['#ebeae8', '#262523'],
  // The eight series of a chart, each with the pale fill of an area in its colour.
  s1: ['#82641c', '#cdad69'],
  's1-tint': ['#f1e7d2', '#3f3112'],
  s2: ['#007883', '#5ec3ce'],
  's2-tint': ['#d2eef1', '#093a3f'],
  s3: ['#98524d', '#e79a93'],
  's3-tint': ['#fce1de', '#492826'],
  s4: ['#437746', '#8bc18c'],
  's4-tint': ['#dceedc', '#223a23'],
  s5: ['#878685', '#757472'],
  's5-tint': ['#efeeed', '#252422'],
  s6: ['#a5a4a3', '#6a6967'],
  's6-tint': ['#efeeed', '#252422'],
  s7: ['#5b5b59', '#b2b1af'],
  's7-tint': ['#efeeed', '#252422'],
  s8: ['#c8c7c6', '#434241'],
  's8-tint': ['#efeeed', '#252422'],
};

/** A rule with each `$name` placeholder filled by the variable of that colour and its value in one colour scheme. */
export function fillColors(rule: string, mode: 0 | 1): string {
  return rule.replace(/\$([a-z][a-z0-9-]*)/g, (_, name: string) => `var(--ursula-${name},${COLORS[name]?.[mode] ?? 'inherit'})`);
}

/** The names of the colour presets. */
export const PRESET_NAMES = ['monochrome', 'blueprint'] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

/**
 * A preset is a table shaped like `COLORS` that holds only the colours it changes; every other colour keeps its value.
 * It changes colours only: the shapes, radii, head bands, port rings and line widths of a drawing stay as they are.
 * `paper` is the colour of the page behind a drawing, which the HTML export and the PNG paint.
 */
export type Preset = Readonly<Record<string, Pair>>;

/** Greys only, no hue; the accent is black in the light scheme and white in the dark one. */
const MONOCHROME: Preset = {
  fg: ['#111111', '#f2f2f2'],
  muted: ['#4a4a4a', '#bdbdbd'],
  faint: ['#6b6b6b', '#999999'],
  line: ['#3a3a3a', '#c4c4c4'],
  border: ['#222222', '#dddddd'],
  hair: ['#dcdcdc', '#333333'],
  surface: ['#ffffff', '#0d0d0d'],
  lane: ['#eeeeee', '#1c1c1c'],
  'chip-fill': ['#f1f1f1', '#1f1f1f'],
  accent: ['#000000', '#ffffff'],
  'start-fill': ['#161616', '#f2f2f2'],
  'accent-tint': ['#e3e3e3', '#2e2e2e'],
  'on-accent': ['#ffffff', '#0d0d0d'],
  bar: ['#bdbdbd', '#4d4d4d'],
  'tint-outer': ['#f6f6f6', '#141414'],
  'tint-inner': ['#f3f3f3', '#121212'],
  'tint-chip': ['#e9e9e9', '#222222'],
  s1: ['#0e0e0e', '#f3f3f3'],
  's1-tint': ['#c0c0c0', '#696969'],
  s2: ['#737373', '#6f6f6f'],
  's2-tint': ['#dbdbdb', '#343434'],
  s3: ['#373737', '#b9b9b9'],
  's3-tint': ['#cbcbcb', '#525252'],
  s4: ['#545454', '#939393'],
  's4-tint': ['#d3d3d3', '#434343'],
  s5: ['#1c1c1c', '#dfdfdf'],
  's5-tint': ['#c4c4c4', '#616161'],
  s6: ['#636363', '#818181'],
  's6-tint': ['#d6d6d6', '#3b3b3b'],
  s7: ['#292929', '#cccccc'],
  's7-tint': ['#c7c7c7', '#595959'],
  s8: ['#454545', '#a6a6a6'],
  's8-tint': ['#cfcfcf', '#4a4a4a'],
  paper: ['#ffffff', '#0d0d0d'],
};

/** A blue sheet with navy lines in the light scheme; a deep blue ground with pale lines in the dark one. */
const BLUEPRINT: Preset = {
  fg: ['#0b2545', '#eaf4ff'],
  muted: ['#2c4b78', '#b7d3f0'],
  faint: ['#3f5f8c', '#8fb5e0'],
  line: ['#1d4a82', '#bcd8f5'],
  border: ['#103a70', '#d9ebff'],
  hair: ['#b3cbe6', '#2c5b94'],
  surface: ['#e8f1fb', '#0b2d56'],
  lane: ['#d6e5f6', '#12407a'],
  'chip-fill': ['#dae7f6', '#12407a'],
  accent: ['#0a5aa8', '#7fdcff'],
  'start-fill': ['#12407a', '#cfe6ff'],
  'accent-tint': ['#c9def5', '#1a4c8c'],
  'on-accent': ['#f4f9ff', '#0b2d56'],
  bg: ['#e8f1fb', '#0b2d56'],
  bar: ['#9db9d9', '#3f6ca6'],
  'tint-outer': ['#dfeaf8', '#0e3566'],
  'tint-inner': ['#e3edf9', '#0d3260'],
  'tint-chip': ['#d2e1f3', '#143f78'],
  s1: ['#0a5aa8', '#7fdcff'],
  's1-tint': ['#bcd3ea', '#3c769d'],
  s2: ['#a14500', '#ffd36b'],
  's2-tint': ['#dacfc9', '#71735f'],
  s3: ['#8a1f78', '#ff9fc0'],
  's3-tint': ['#d5c7e1', '#715d83'],
  s4: ['#17703f', '#8fe6a6'],
  's4-tint': ['#bed7d5', '#427b78'],
  s5: ['#5236b0', '#c2b2ff'],
  's5-tint': ['#caccec', '#58659d'],
  s6: ['#a3202f', '#ffab80'],
  's6-tint': ['#dac7d2', '#716268'],
  s7: ['#3b4f63', '#bccade'],
  's7-tint': ['#c5d1dd', '#69819d'],
  s8: ['#6b5a00', '#8aa6cc'],
  's8-tint': ['#cfd3c9', '#49678c'],
  paper: ['#e8f1fb', '#0b2d56'],
};

/** The presets by name. A user can copy one (see `presetCss`) and edit it. */
export const PRESETS: Readonly<Record<PresetName, Preset>> = { monochrome: MONOCHROME, blueprint: BLUEPRINT };

/** The preset called `name`; throws an error that lists the presets when there is none. */
export function presetNamed(name: unknown): Preset {
  const found = typeof name === 'string' && (PRESET_NAMES as readonly string[]).includes(name) ? PRESETS[name as PresetName] : undefined;
  if (found !== undefined) return found;
  const near = typeof name === 'string' ? closest(name, PRESET_NAMES) : undefined;
  throw new UrsulaError(`unknown preset ${JSON.stringify(name)}; the presets are ${PRESET_NAMES.join(', ')}`, 'preset', undefined, near === undefined ? {} : { suggestion: near });
}

/** The page behind a drawing, light and dark; the HTML export and a PNG paint it. */
export const PAPER: Pair = ['#ffffff', '#16181d'];

/** The page colour behind a drawing in `preset`: the preset's own, or `PAPER`. */
export function paperOf(preset: PresetName | undefined): Pair {
  return preset === undefined ? PAPER : (presetNamed(preset)['paper'] ?? PAPER);
}

/** Every colour of a drawing in `preset` (the plain colours when absent), as a table. */
export function colorsOf(preset: PresetName | undefined): ColorTable {
  return preset === undefined ? COLORS : { ...COLORS, ...presetNamed(preset) };
}

/** The declarations of one colour scheme of a table, one per line, each indented by `indent`. */
function declarations(table: Preset, mode: 0 | 1, indent: string): string {
  return Object.entries(table)
    .map(([name, pair]) => `${indent}--ursula-${name}: ${pair[mode]};`)
    .join('\n');
}

/**
 * One preset as CSS text: the light colours on `:root`, the dark ones under `prefers-color-scheme: dark`. Pasted in a
 * style sheet it gives every drawing on the page the preset; edit a value there to change that colour.
 */
export function presetCss(name: PresetName): string {
  const table = presetNamed(name);
  return `:root {\n${declarations(table, 0, '  ')}\n}\n\n@media (prefers-color-scheme: dark) {\n  :root {\n${declarations(table, 1, '    ')}\n  }\n}`;
}

const DARK_RULES_AT = '\n@media (prefers-color-scheme: dark){\n';

/**
 * An SVG with the fallback of every colour variable taken from `preset`: in each style sheet the light rules take the
 * light value and the rules under `prefers-color-scheme: dark` the dark one. Colours the preset does not name keep
 * their values; variables set in CSS still win. Without a preset the SVG is returned as it is.
 */
export function withPreset(svg: string, preset: PresetName | undefined): string {
  if (preset === undefined) return svg;
  const table = presetNamed(preset);
  const swap = (css: string, mode: 0 | 1): string =>
    css.replace(/var\(--ursula-([a-z0-9-]+),([^)]*)\)/g, (whole, name: string) => {
      const value = table[name]?.[mode];
      return value === undefined ? whole : `var(--ursula-${name},${value})`;
    });
  return svg.replace(/<style>([\s\S]*?)<\/style>/g, (_, css: string) => {
    const at = css.indexOf(DARK_RULES_AT);
    return `<style>${at < 0 ? swap(css, 0) : `${swap(css.slice(0, at), 0)}${swap(css.slice(at), 1)}`}</style>`;
  });
}
