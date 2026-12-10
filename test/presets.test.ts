import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCommand } from '../src/command/run.ts';
import { renderHtml } from '../src/html.ts';
import { render, renderTextSvg, UrsulaError } from '../src/index.ts';
import { COLORS, colorsOf, PRESET_NAMES, PRESETS, presetCss, presetNamed, withPreset } from '../src/render/colors.ts';
import type { ColorTable, PresetName } from '../src/render/colors.ts';
import { paperOf, PAPER } from '../src/render/html.ts';
import { bakeSvg } from '../src/render/png.ts';
import type { ResvgModule } from '../src/render/png.ts';
import { sceneStyleSheet } from '../src/render/scene-svg.ts';
import { callTool } from '../src/mcp/tools.ts';

const OFFICIAL = join(import.meta.dirname, '../site/examples/official');
const EXAMPLES = readdirSync(OFFICIAL).flatMap((type) =>
  readdirSync(join(OFFICIAL, type))
    .filter((f) => f.endsWith('.mmd'))
    .sort()
    .map((f) => ({ id: `${type}/${f}`, src: readFileSync(join(OFFICIAL, type, f), 'utf8') })),
);

const FLOW = 'flowchart LR\n  a([Start]) --> b{Choose}\n  b -->|yes| c[Done]\n  b -.-> d[(Store)]';
const PIE = 'pie\n  "a" : 1\n  "b" : 2\n  "c" : 3';

// ---- Contrast, as WCAG 2 defines it -------------------------------------------------------------------------------

function luminance(hex: string): number {
  const channel = (i: number): number => {
    const v = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// ---- What a drawing paints, read from the style sheets it writes ----------------------------------------------------

interface Rule {
  selector: string;
  declarations: Map<string, string>;
}

/** The rules of the light half of every style sheet in `svgs`. */
function rulesOf(svgs: readonly string[]): Rule[] {
  const rules: Rule[] = [];
  for (const svg of svgs) {
    for (const sheet of svg.matchAll(/<style>([\s\S]*?)<\/style>/g)) {
      const light = (sheet[1] ?? '').split('\n@media')[0] ?? '';
      for (const m of light.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const declarations = new Map<string, string>();
        for (const d of (m[2] ?? '').split(';')) {
          const at = d.indexOf(':');
          if (at > 0) declarations.set(d.slice(0, at).trim(), d.slice(at + 1).trim());
        }
        rules.push({ selector: (m[1] ?? '').trim(), declarations });
      }
    }
  }
  return rules;
}

/** The colour name a declaration value reads, when it reads one. */
const nameIn = (value: string | undefined): string | undefined => /^var\(--ursula-([a-z0-9-]+),/.exec(value ?? '')?.[1];

interface Usage {
  /** Colours of text. */
  text: Set<string>;
  /** Colours of a line or an outline that identifies something. */
  stroke: Set<string>;
  /** Colours a shape is filled with. */
  face: Set<string>;
}

function usageOf(rules: readonly Rule[]): Usage {
  const usage: Usage = { text: new Set(), stroke: new Set(), face: new Set() };
  for (const { declarations } of rules) {
    const isText = declarations.has('font') || declarations.has('font-size') || declarations.has('text-anchor');
    const fill = nameIn(declarations.get('fill'));
    const stroke = nameIn(declarations.get('stroke'));
    if (fill !== undefined) (isText ? usage.text : usage.face).add(fill);
    if (stroke !== undefined && declarations.get('stroke-width') !== '0') usage.stroke.add(stroke);
  }
  return usage;
}

const textSvg = (src: string): string => {
  const drawn = renderTextSvg(src, 100);
  if ('error' in drawn) throw new Error(drawn.error);
  return drawn.svg;
};

// Style sheets of every official example, of the whole scene sheet, and of a terminal drawing as SVG.
const SHEETS = [...EXAMPLES.map((e) => render(e.src)), `<style>${sceneStyleSheet()}</style>`, textSvg(FLOW)];
const USED = usageOf(rulesOf(SHEETS));

// ---- The pairs a drawing uses ----------------------------------------------------------------------------------------

/** Faces that carry text, lines and outlines: the page, boxes, filled bands, chips and the tints of C4 boundaries. */
const HOSTS = ['surface', 'lane', 'chip-fill', 'accent-tint', 'tint-outer', 'tint-inner', 'tint-chip'];

/** Text colour -> the faces it is set on. A start box is the one face with its own text colour. */
const TEXT_ON: Record<string, string[]> = {
  fg: HOSTS,
  muted: HOSTS,
  faint: ['surface', 'lane'],
  accent: ['surface', 'lane', 'chip-fill', 'accent-tint'],
  'on-accent': ['start-fill'],
};

/** Line colour -> the faces it is drawn on. */
const STROKE_ON: Record<string, string[]> = {
  line: ['surface', 'lane', 'tint-outer', 'tint-inner'],
  border: ['surface', 'lane', 'chip-fill', 'tint-outer', 'tint-inner'],
  faint: ['surface', 'lane', 'tint-outer', 'tint-inner'],
  fg: ['surface', 'lane', 'accent-tint'],
  accent: ['surface', 'lane', 'tint-outer', 'tint-inner', 'accent-tint'],
  muted: ['surface'],
  // The eight series, as lines and dots of a chart, on the page.
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`s${n}`, ['surface']])),
};

/**
 * Strokes that are not required to reach 3:1, with the reason. `hair` is the hairline of a zone, a rule or a grid: it
 * separates and decorates, and nothing is lost where it is faint. `surface` is the page colour used as a halo behind a
 * value or as a gap between the cells of a record.
 */
const DECORATIVE_STROKES = new Set(['hair', 'surface']);

/** Fills that are neither a ground for text or lines nor text: marks of a chart, and the none of a panel. */
const MARKS = new Set(['bar', 'start-fill', 'panel', 'bg', ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) => [`s${n}`, `s${n}-tint`])]);

interface Pair {
  kind: 'text' | 'line';
  colour: string;
  ground: string;
  need: number;
}

const PAIRS: Pair[] = [
  ...Object.entries(TEXT_ON).flatMap(([colour, grounds]) => grounds.map((ground): Pair => ({ kind: 'text', colour, ground, need: 4.5 }))),
  ...Object.entries(STROKE_ON).flatMap(([colour, grounds]) => grounds.map((ground): Pair => ({ kind: 'line', colour, ground, need: 3 }))),
];

/** The terminal drawing as SVG sets its text and lines on `bg`, which a preset or the page paints. */
const ON_BG: Pair[] = [
  ...['fg', 'muted', 'accent'].map((colour): Pair => ({ kind: 'text', colour, ground: 'bg', need: 4.5 })),
  ...['line', 'faint', 'fg', 'accent'].map((colour): Pair => ({ kind: 'line', colour, ground: 'bg', need: 3 })),
];

/** The colour values of a table in one scheme; `bg` is the page when the table paints none. */
function valueOf(table: ColorTable, name: string, mode: 0 | 1, preset: PresetName | undefined): string {
  if (name === 'bg') {
    const bg = table['bg']?.[mode];
    return bg !== undefined && bg.startsWith('#') ? bg : paperOf(preset)[mode];
  }
  const value = table[name]?.[mode];
  if (value === undefined || !value.startsWith('#')) throw new Error(`no colour value for ${name}`);
  return value;
}

function failures(preset: PresetName | undefined, pairs: readonly Pair[]): string[] {
  const table = colorsOf(preset);
  return ([0, 1] as const).flatMap((mode) =>
    pairs.flatMap((p) => {
      const ratio = contrast(valueOf(table, p.colour, mode, preset), valueOf(table, p.ground, mode, preset));
      return ratio >= p.need ? [] : [`${preset ?? 'default'} ${mode === 0 ? 'light' : 'dark'}: ${p.kind} ${p.colour} on ${p.ground} is ${ratio.toFixed(2)}:1, needs ${p.need}:1`];
    }),
  );
}

describe('what the pairs cover', () => {
  it('names every colour that official drawings use for text', () => {
    // Text of a chart and of a diagram title is `fg`, `muted`, `faint`, `accent` or `on-accent`; the text of a terminal drawing is `fg`, `muted`, `accent`.
    expect([...USED.text].filter((name) => !(name in TEXT_ON))).toEqual([]);
  });

  it('names every colour that official drawings stroke', () => {
    expect([...USED.stroke].filter((name) => !(name in STROKE_ON) && !DECORATIVE_STROKES.has(name))).toEqual([]);
  });

  it('names every face that official drawings paint', () => {
    // Arrowheads, dots and the marks of a terminal drawing are filled with a text or line colour.
    const known = new Set([...HOSTS, ...MARKS, ...Object.keys(TEXT_ON), ...Object.keys(STROKE_ON)]);
    expect([...USED.face].filter((name) => !known.has(name))).toEqual([]);
  });

  it('keeps each host in the table of colours', () => {
    for (const name of [...HOSTS, ...Object.keys(TEXT_ON), ...Object.keys(STROKE_ON)]) expect(Object.keys(COLORS)).toContain(name);
  });
});

/**
 * Pairs of the plain colours that fall short. They are listed, not changed: the plain colours are the look every
 * drawing without a preset has.
 */
const PLAIN_SHORT = [
  'default light: text faint on surface is 3.54:1, needs 4.5:1',
  'default light: text faint on lane is 3.14:1, needs 4.5:1',
  'default dark: text faint on surface is 3.87:1, needs 4.5:1',
  'default dark: text faint on lane is 3.32:1, needs 4.5:1',
  'default light: line s6 on surface is 2.42:1, needs 3:1',
  'default light: line s8 on surface is 1.64:1, needs 3:1',
  'default dark: line s8 on surface is 1.80:1, needs 3:1',
];

describe('contrast of the plain colours', () => {
  it('falls short only where the list above says', () => {
    const found = failures(undefined, [...PAIRS, ...ON_BG]);
    const unexpected = found.filter((line) => !PLAIN_SHORT.includes(line));
    expect(unexpected).toEqual([]);
  });
});

describe.each(PRESET_NAMES)('contrast of the %s preset', (name) => {
  it('sets every text 4.5:1 and every line 3:1 against its ground, in both schemes', () => {
    expect(failures(name, [...PAIRS, ...ON_BG])).toEqual([]);
  });

  it('keeps the series apart: no two series share a colour in one scheme', () => {
    for (const mode of [0, 1] as const) {
      const values = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => PRESETS[name][`s${n}`]?.[mode]);
      expect(new Set(values).size).toBe(8);
    }
  });

  it('names only colours of the table, plus the page', () => {
    for (const key of Object.keys(PRESETS[name])) expect(key === 'paper' || key in COLORS).toBe(true);
  });
});

describe('the monochrome preset', () => {
  it('has no hue: every colour has equal red, green and blue', () => {
    for (const [key, pair] of Object.entries(PRESETS.monochrome)) {
      for (const value of pair) {
        if (!value.startsWith('#')) continue;
        expect(value, key).toMatch(/^#([0-9a-f]{2})\1\1$/);
      }
    }
  });

  it('makes the accent black in the light scheme and white in the dark one', () => {
    expect(PRESETS.monochrome['accent']).toEqual(['#000000', '#ffffff']);
  });
});

describe('the blueprint preset', () => {
  it('reads blue: the ground of the dark scheme is a deep blue and its lines are pale', () => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt((PRESETS.blueprint['surface']?.[1] ?? '').slice(i, i + 2), 16)) as [number, number, number];
    expect(b).toBeGreaterThan(r + 30);
    expect(b).toBeGreaterThan(g);
    expect(luminance(PRESETS.blueprint['line']?.[1] ?? '#000000')).toBeGreaterThan(0.5);
  });
});

// ---- The effect on every output --------------------------------------------------------------------------------------

/** Every `var(--ursula-name,value)` of a text in the order it appears, as `[name, value]`. */
function fallbacks(text: string): Array<[string, string]> {
  return [...text.matchAll(/var\(--ursula-([a-z0-9-]+),([^)]*)\)/g)].map((m) => [m[1] ?? '', m[2] ?? '']);
}

describe('a preset on a drawing', () => {
  it.each(PRESET_NAMES)('turns every fallback of %s to the value of the preset, light first and dark after', (name) => {
    const svg = render(FLOW, { preset: name });
    const [light, dark] = svg.split('\n@media (prefers-color-scheme: dark){\n') as [string, string];
    expect(dark).toBeDefined();
    const table = colorsOf(name);
    for (const [colour, value] of fallbacks(light)) expect(value, colour).toBe(table[colour]?.[0]);
    for (const [colour, value] of fallbacks(dark)) expect(value, colour).toBe(table[colour]?.[1]);
  });

  it.each(PRESET_NAMES)('does the same for a chart of %s', (name) => {
    const svg = render(PIE, { preset: name });
    const table = colorsOf(name);
    const [light] = svg.split('\n@media (prefers-color-scheme: dark){\n') as [string, string];
    for (const [colour, value] of fallbacks(light)) expect(value, colour).toBe(table[colour]?.[0]);
    expect(svg).toContain(`var(--ursula-s1,${PRESETS[name]['s1']?.[0]})`);
  });

  it('changes colours only: with the colour values taken out, a drawing is the same with and without a preset', () => {
    const plain = (svg: string): string => svg.replace(/var\(--ursula-([a-z0-9-]+),[^)]*\)/g, 'var(--ursula-$1)');
    for (const name of PRESET_NAMES) for (const e of EXAMPLES.filter((_, i) => i % 12 === 0)) expect(plain(render(e.src, { preset: name })), e.id).toBe(plain(render(e.src)));
  });

  it('is the plain drawing byte for byte when no preset is given', () => {
    expect(render(FLOW, {})).toBe(render(FLOW));
    expect(withPreset(render(FLOW), undefined)).toBe(render(FLOW));
  });

  it('lets CSS variables win: the variable is still read, with the fallback of the preset', () => {
    expect(render(FLOW, { preset: 'blueprint' })).toContain('stroke:var(--ursula-border,#103a70)');
  });

  it('draws the terminal drawing as SVG in the preset', () => {
    const drawn = renderTextSvg(FLOW, 80, { preset: 'blueprint' });
    expect('svg' in drawn && drawn.svg).toContain('var(--ursula-bg,#e8f1fb)');
    expect(renderTextSvg(FLOW, 80)).toEqual({ svg: textSvg(FLOW) });
  });

  it('puts the colours of the preset in an HTML page, and its ground as the page', () => {
    const page = renderHtml(FLOW, { preset: 'blueprint' });
    expect(page).toContain('--ursula-paper:#e8f1fb');
    expect(page).toContain('--ursula-paper:#0b2d56');
    expect(page).toContain('--ursula-fg:#0b2545');
    expect(page).toContain('--ursula-bg:#0b2d56');
    expect(page).toContain('var(--ursula-surface,#e8f1fb)');
  });

  it('keeps the page and the colours of an HTML page without a preset', () => {
    const page = renderHtml(FLOW);
    expect(page).toContain(`--ursula-paper:${PAPER[0]}`);
    expect(page).not.toContain('--ursula-bg:');
    expect(page).toContain('--ursula-fg:#201f1e');
  });
});

describe('presetCss', () => {
  it.each(PRESET_NAMES)('writes %s as CSS with a light :root and a dark one', (name) => {
    const css = presetCss(name);
    expect(css).toMatch(/^:root \{\n  --ursula-/);
    expect(css).toContain('@media (prefers-color-scheme: dark) {\n  :root {\n    --ursula-');
    for (const [colour, [light, dark]] of Object.entries(PRESETS[name])) {
      expect(css).toContain(`  --ursula-${colour}: ${light};`);
      expect(css).toContain(`    --ursula-${colour}: ${dark};`);
    }
  });
});

describe('an unknown preset', () => {
  it('is an UrsulaError that names the presets', () => {
    expect(() => presetNamed('sepia')).toThrow(UrsulaError);
    expect(() => presetNamed('sepia')).toThrow(`the presets are ${PRESET_NAMES.join(', ')}`);
  });

  it('suggests the nearest name', () => {
    try {
      presetNamed('blueprnt');
      expect.unreachable();
    } catch (err) {
      expect((err as UrsulaError).suggestion).toBe('blueprint');
    }
  });

  it.each([
    ['render', () => render(FLOW, { preset: 'sepia' as PresetName })],
    ['renderHtml', () => renderHtml(FLOW, { preset: 'sepia' as PresetName })],
    ['renderTextSvg', () => renderTextSvg(FLOW, 80, { preset: 'sepia' as PresetName })],
  ])('throws from %s', (_name, call) => {
    expect(call).toThrow(UrsulaError);
  });
});

// ---- The command, the PNG and the MCP tool --------------------------------------------------------------------------------

const resvg = createRequire(import.meta.url)('@resvg/resvg-js') as ResvgModule;
const read = (src: string) => () => src;

describe('the command', () => {
  it('draws with --preset in svg, text-svg and html', () => {
    for (const format of ['svg', 'text-svg', 'html']) {
      const plain = runCommand(['--format', format], read(FLOW));
      const out = runCommand(['--format', format, '--preset', 'blueprint'], read(FLOW));
      expect(out.code, format).toBe(0);
      expect(out.stdout, format).not.toBe(plain.stdout);
      expect(out.stdout, format).toContain('#0b2d56');
      expect(plain.stdout, format).not.toContain('#0b2d56');
    }
  });

  it('keeps the terminal text as it is', () => {
    for (const color of [[], ['--color']]) {
      const plain = runCommand(['--format', 'text', ...color], read(FLOW));
      expect(runCommand(['--format', 'text', '--preset', 'monochrome', ...color], read(FLOW))).toEqual(plain);
    }
  });

  it('exits 2 with the usage for a preset it does not know', () => {
    const out = runCommand(['--preset', 'sepia'], read(FLOW));
    expect(out.code).toBe(2);
    expect(out.stdout).toBe('');
    expect(out.stderr).toContain('--preset monochrome|blueprint');
  });

  it('exits 2 when --preset has no value', () => {
    expect(runCommand(['--preset'], read(FLOW)).code).toBe(2);
  });

  it('names --preset and its values in --help', () => {
    const help = runCommand(['--help'], read(FLOW)).stdout;
    expect(help).toContain('--preset');
    for (const name of PRESET_NAMES) expect(help).toContain(name);
  });
});

describe('a preset in a PNG', () => {
  const svg = render(FLOW, { preset: 'blueprint' });

  it('bakes the values of the preset in each scheme, and no variable', () => {
    for (const theme of ['light', 'dark'] as const) {
      const baked = bakeSvg(svg, theme, 'blueprint');
      expect(baked).not.toContain('var(');
      expect(baked).toContain(`fill:${PRESETS.blueprint['surface']?.[theme === 'dark' ? 1 : 0]}`);
    }
  });

  it('paints the page colour of the preset behind the drawing', () => {
    for (const [theme, mode] of [['light', 0], ['dark', 1]] as const) {
      const pixels = new resvg.Resvg(bakeSvg(svg, theme, 'blueprint'), { fitTo: { mode: 'zoom', value: 1 }, background: paperOf('blueprint')[mode], font: { loadSystemFonts: false } }).render() as unknown as { pixels: Uint8Array };
      const hex = [...pixels.pixels.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('');
      expect(`#${hex}`).toBe(PRESETS.blueprint['paper']?.[mode]);
    }
  });

  it('is drawn by the command with --preset and differs from the plain PNG', () => {
    const host = { loadPng: () => resvg };
    const plain = runCommand(['--format', 'png', '--theme', 'dark', '--scale', '1'], read(FLOW), host);
    const blue = runCommand(['--format', 'png', '--theme', 'dark', '--scale', '1', '--preset', 'blueprint'], read(FLOW), host);
    expect(blue.code).toBe(0);
    expect(blue.bytes).not.toEqual(plain.bytes);
  });

  it('is drawn by renderPng with the preset option', async () => {
    const { renderPng } = await import('../src/png.ts');
    const plain = await renderPng(FLOW, { scale: 1, theme: 'dark' });
    const blue = await renderPng(FLOW, { scale: 1, theme: 'dark', preset: 'blueprint' });
    expect(blue).not.toEqual(plain);
  });
});

describe('the MCP render tool', () => {
  it('takes preset', () => {
    const out = callTool('render', { source: FLOW, format: 'svg', preset: 'blueprint' });
    expect(out.isError).toBe(false);
    expect(out.content[0]).toMatchObject({ type: 'text' });
    expect(JSON.stringify(out.content[0])).toContain('#0b2d56');
  });

  it('keeps the terminal text as it is', () => {
    expect(callTool('render', { source: FLOW, preset: 'blueprint' })).toEqual(callTool('render', { source: FLOW }));
  });

  it('refuses a preset it does not know with its usual argument error', () => {
    expect(() => callTool('render', { source: FLOW, preset: 'sepia' })).toThrow('"preset" must be one of monochrome, blueprint');
  });
});
