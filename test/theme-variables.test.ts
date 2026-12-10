import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkReport } from '../src/command/draw.ts';
import { selectFrontEnd } from '../src/index.ts';
import { COLORS } from '../src/render/colors.ts';
import { bakeSvg } from '../src/render/png.ts';
import { contrast, readColour, READABLE } from '../src/style/colour.ts';
import type { Rgba } from '../src/style/colour.ts';
import { rootColours, themeColours, THEME_VARIABLES } from '../src/style/theme-variables.ts';

const OFFICIAL = join(import.meta.dirname, '..', 'site', 'examples', 'official');
const CHECK = { format: 'check' as const, legend: true, color: false, check: false, fix: false };
const colour = (text: string): Rgba => readColour(text) as Rgba;
const svgOf = (src: string, preset?: 'monochrome' | 'blueprint'): string => selectFrontEnd(src).svg(src, preset === undefined ? {} : { preset });
const front = (vars: Record<string, string>, body = 'flowchart LR\n  A[Start] -->|go| B{Ok?}'): string =>
  `---\nconfig:\n  themeVariables:\n${Object.entries(vars).map(([k, v]) => `    ${k}: '${v}'`).join('\n')}\n---\n${body}`;

describe('theme variables', () => {
  it('maps the main variables to the colours of a drawing', () => {
    expect(THEME_VARIABLES).toEqual({ primaryColor: 'surface', primaryTextColor: 'fg', textColor: 'fg', primaryBorderColor: 'border', lineColor: 'line', background: 'bg' });
    expect(themeColours(front({ primaryTextColor: '#123', primaryBorderColor: 'Teal', lineColor: 'rgb(1, 2, 3)', background: '#FFF' }))).toEqual({
      colours: { fg: '#112233', border: '#008080', line: '#010203', bg: '#ffffff' },
      notes: [],
    });
  });

  it('reads an init directive, which wins over the front matter', () => {
    const src = `${front({ lineColor: '#111', primaryBorderColor: '#222' })}\n%%{init: {'theme': 'base', 'themeVariables': {'lineColor': '#d33'}}}%%`;
    expect(themeColours(src).colours).toEqual({ line: '#dd3333', border: '#222222' });
    expect(svgOf(src)).toMatch(/^<svg style="--ursula-line:#dd3333;--ursula-border:#222222" /);
  });

  it('takes textColor only where no primaryTextColor is written', () => {
    expect(themeColours(front({ textColor: '#111' })).colours).toEqual({ fg: '#111111' });
    expect(themeColours(front({ primaryTextColor: '#222', textColor: '#111' })).colours).toEqual({ fg: '#222222' });
    expect(themeColours(front({ textColor: '#111', primaryTextColor: '#222' })).colours).toEqual({ fg: '#222222' });
  });

  it('names every variable it does not apply, with its line', () => {
    const src = "---\nconfig:\n  themeVariables:\n    git0: '#ff0000'\n    primaryColor: 'url(#a)'\n    lineColor: red;fill:blue\n    xyChart:\n      titleColor: '#ff0000'\n    fontFamily: Arial\n---\nflowchart LR\n  A --> B";
    expect(themeColours(src)).toEqual({
      colours: {},
      notes: [
        { line: 4, text: "theme variable 'git0' is not applied" },
        { line: 5, text: "theme variable 'primaryColor' is not applied: not a colour" },
        { line: 6, text: "theme variable 'lineColor' is not applied: not a colour" },
        { line: 8, text: "theme variable 'xyChart.titleColor' is not applied" },
        { line: 9, text: "theme variable 'fontFamily' is not applied" },
      ],
    });
    const svg = svgOf(src);
    expect(svg).not.toContain('url(#a)');
    expect(svg).not.toContain('fill:blue');
    expect(svg).toMatch(/^<svg xmlns/);
    expect(checkReport(src, CHECK)).toContain("style: line 4: theme variable 'git0' is not applied\nstyle: line 5: theme variable 'primaryColor' is not applied: not a colour\n");
  });

  it('writes a colour in one form whatever its notation, and takes no notation a browser rejects', () => {
    for (const [value, written] of [['#ABC', '#aabbcc'], ['Teal', '#008080'], ['rgb(1 2 3 / 50%)', '#01020380'], ['hsl(120deg, 100%, 25%)', '#008000']] as const) {
      expect(themeColours(front({ lineColor: value })), value).toEqual({ colours: { line: written }, notes: [] });
    }
    for (const value of ['rgb(0%, 0, 0)', 'rgb(1 2 3, 0.5)', 'rgba(0,0,0 / 50%)', 'rgb(0,0,1.)', 'none', 'transparent']) {
      expect(themeColours(front({ lineColor: value })), value).toEqual({ colours: {}, notes: [{ line: 4, text: "theme variable 'lineColor' is not applied: not a colour" }] });
    }
  });

  it('leaves a drawing without mapped variables as it is', () => {
    const plain = 'flowchart LR\n  A[Start] -->|go| B{Ok?}';
    expect(svgOf(front({ git0: '#f00' }, plain)).replace(/<title>[^<]*<\/title>/, '')).toBe(svgOf(plain).replace(/<title>[^<]*<\/title>/, ''));
    expect(svgOf(plain)).toMatch(/^<svg xmlns/);
  });

  it('does not name the variables a radar chart reads by itself', () => {
    const src = readFileSync(join(OFFICIAL, 'radar', '03-example-on-config-and-theme.mmd'), 'utf8');
    expect(themeColours(src, 'radar').notes).toEqual([]);
    expect(themeColours(src, 'flowchart').notes).toHaveLength(4);
  });

  it('applies none of the variables of the official examples, and names each of them', () => {
    const examples = readdirSync(OFFICIAL).flatMap((type) =>
      readdirSync(join(OFFICIAL, type))
        .filter((f) => f.endsWith('.mmd'))
        .map((f) => ({ name: `${type}/${f}`, src: readFileSync(join(OFFICIAL, type, f), 'utf8') }))
        .filter((e) => e.src.includes('themeVariables')),
    );
    expect(examples).toHaveLength(16);
    let noted = 0;
    for (const { name, src } of examples) {
      const found = themeColours(src, selectFrontEnd(src).name);
      expect(found.colours, name).toEqual({});
      expect(svgOf(src), name).toMatch(/^<svg xmlns/);
      const lines = checkReport(src, CHECK).split('\n').filter((l) => l.startsWith('style: '));
      expect(lines.length, name).toBe(Math.min(found.notes.length, 5) + (found.notes.length > 5 ? 1 : 0));
      for (const n of found.notes) expect(src.split('\n')[n.line - 1], `${name} line ${n.line}`).toContain(/'([^'.]+\.)?([^']+)'/.exec(n.text)?.[2] as string);
      noted += found.notes.length;
    }
    // Every variable of these examples but the three curve colours and the opacity that the radar chart reads.
    expect(noted).toBe(52);
  });
});

describe('a face the diagram chose', () => {
  const steps = [0, 64, 128, 160, 192, 255];
  const faces = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`)));

  it('gets a text that reads on it, on its bands and on the ground, in one set of colours for both schemes', () => {
    for (const face of faces) {
      const c = themeColours(front({ primaryColor: face })).colours;
      expect(c['surface']).toBe(face);
      for (const text of ['fg', 'muted']) {
        for (const under of ['surface', 'lane', 'chip-fill']) {
          // The second-line text on a band is held to the contrast of large text; on the face it reads as body text.
          const least = text === 'muted' && under !== 'surface' ? 3 : READABLE;
          expect(contrast(colour(c[text] as string), colour(c[under] as string)), `${face} ${text} on ${under}`).toBeGreaterThanOrEqual(least);
        }
      }
      expect(contrast(colour(c['fg'] as string), colour(c['bg'] as string)), `${face} fg on the ground`).toBeGreaterThanOrEqual(READABLE);
      expect(contrast(colour(c['muted'] as string), colour(c['bg'] as string)), `${face} muted on the ground`).toBeGreaterThanOrEqual(3);
    }
  });

  it('takes the ground, the lines and the outlines of the scheme its text belongs to', () => {
    const dark = themeColours(front({ primaryColor: '#102040' })).colours;
    expect(dark['fg']).toBe(COLORS['fg']?.[1]);
    for (const name of ['line', 'border', 'hair', 'faint']) expect(dark[name], name).toBe(COLORS[name]?.[1]);
    expect(dark['bg']).toBe(COLORS['surface']?.[1]);
    const light = themeColours(front({ primaryColor: '#dcefdc', lineColor: '#437746' })).colours;
    expect(light['fg']).toBe(COLORS['fg']?.[0]);
    expect(light['bg']).toBe(COLORS['surface']?.[0]);
    // What the source names is kept.
    expect(light['line']).toBe('#437746');
  });

  it('keeps the text colour the source gives', () => {
    const c = themeColours(front({ primaryColor: '#102040', primaryTextColor: '#ffd600', background: '#000' })).colours;
    expect(c['fg']).toBe('#ffd600');
    expect(c['bg']).toBe('#000000');
  });
});

describe('every face a text can stand on', () => {
  /** The diagram types whose boxes carry zones, tints, bands or chips. */
  const TYPES = ['c4', 'architecture', 'class', 'er', 'requirement', 'state', 'flowchart', 'swimlane', 'block'];
  /** The faces `primaryColor` fixes, and the texts that stand on them. */
  const FACES = ['surface', 'lane', 'chip-fill', 'tint-outer', 'tint-inner', 'tint-chip'];
  const TEXTS = ['fg', 'muted'];
  /** The face of a start box and its text follow the scheme together, as in a drawing without theme variables. */
  const WITH_SCHEME: Record<string, string> = { 'start-fill': 'on-accent' };
  /** Fills that are marks and not faces: lines, dots and bars. */
  const MARKS = ['line', 'border', 'accent', 'fg', 'faint', 'hair'];

  /** The colour variables the drawn elements of an SVG take their fill from: of its texts, and of everything else. */
  const fills = (svg: string): { texts: Set<string>; others: Set<string> } => {
    const sheet = (/<style>([\s\S]*?)<\/style>/.exec(svg)?.[1] ?? '').split('\n@media')[0] ?? '';
    const elements = [...svg.replace(/<style>[\s\S]*?<\/style>/, '').matchAll(/<(\w+)[^>]*? class="([^"]*)"/g)].map((m) => ({ text: m[1] === 'text' || m[1] === 'tspan', classes: new Set((m[2] ?? '').split(' ')) }));
    const found = { texts: new Set<string>(), others: new Set<string>() };
    for (const rule of sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const name = /(?:^|;)fill:var\(--ursula-([a-z0-9-]+)/.exec(rule[2] ?? '')?.[1];
      if (name === undefined) continue;
      for (const selector of (rule[1] ?? '').split(',')) {
        const classes = [...(selector.trim().split(/\s+/).pop() ?? '').matchAll(/\.([\w-]+)/g)].map((m) => m[1] as string);
        if (classes.length === 0) continue;
        for (const e of elements) if (classes.every((c) => e.classes.has(c))) (e.text ? found.texts : found.others).add(name);
      }
    }
    return found;
  };

  it('is fixed by primaryColor in every official example of the diagrams with zones, tints, bands or chips', () => {
    const seen = { texts: new Set<string>(), faces: new Set<string>() };
    let drawn = 0;
    for (const type of TYPES) {
      for (const file of readdirSync(join(OFFICIAL, type)).filter((f) => f.endsWith('.mmd'))) {
        const src = `%%{init: {"themeVariables": {"primaryColor": "#000000"}}}%%\n${readFileSync(join(OFFICIAL, type, file), 'utf8')}`;
        const svg = svgOf(src);
        const fixed = rootColours(svg);
        const used = fills(svg);
        drawn++;
        for (const name of used.texts) {
          seen.texts.add(name);
          if (!Object.values(WITH_SCHEME).includes(name)) expect(Object.keys(fixed), `${type}/${file}: text ${name}`).toContain(name);
        }
        for (const name of used.others) {
          if (MARKS.includes(name) || Object.hasOwn(WITH_SCHEME, name)) continue;
          seen.faces.add(name);
          // A face that follows the scheme under a text that does not is the text nobody can read.
          expect(Object.keys(fixed), `${type}/${file}: face ${name}`).toContain(name);
        }
      }
    }
    expect(drawn).toBeGreaterThan(100);
    // The table of faces and texts below covers what these drawings use.
    expect([...seen.faces].sort()).toEqual([...FACES].sort());
    expect([...seen.texts].sort()).toEqual([...TEXTS, 'on-accent'].sort());
  });

  it('carries a text that reads on it, for every primaryColor', () => {
    const steps = [0, 64, 128, 160, 192, 255];
    const primaries = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`)));
    expect(primaries).toHaveLength(216);
    for (const face of primaries) {
      const c = themeColours(front({ primaryColor: face })).colours;
      for (const text of TEXTS) {
        for (const under of FACES) {
          // The second-line text is held to the contrast of body text on the face and of large text elsewhere.
          const least = text === 'muted' && under !== 'surface' ? 3 : READABLE;
          expect(contrast(colour(c[text] as string), colour(c[under] as string)), `${face} ${text} on ${under}`).toBeGreaterThanOrEqual(least);
        }
      }
    }
    // A start box keeps its own face and text, each scheme its pair.
    for (const mode of [0, 1]) expect(contrast(colour(COLORS['on-accent']?.[mode] as string), colour(COLORS['start-fill']?.[mode] as string))).toBeGreaterThanOrEqual(READABLE);
  });

  it('keeps the name of a C4 boundary readable on a black primaryColor', () => {
    const c = themeColours('%%{init: {"themeVariables": {"primaryColor": "#000000"}}}%%\nC4Container\n  System_Boundary(b, "Boundary") {\n    Container(w, "Web", "JS")\n  }').colours;
    expect(contrast(colour(c['fg'] as string), colour(c['tint-outer'] as string))).toBeGreaterThanOrEqual(READABLE);
  });
});

describe('a primaryColor that lets the page show', () => {
  const src = '%%{init: {"themeVariables": {"primaryColor": "#ff000080", "lineColor": "#0000ff", "primaryTextColor": "#00ff00"}}}%%\nflowchart LR\n  A --> B';

  it('is left out and named, and the other variables are applied', () => {
    expect(themeColours(src)).toEqual({
      colours: { line: '#0000ff', fg: '#00ff00' },
      notes: [{ line: 1, text: "theme variable 'primaryColor' is not applied: not an opaque colour" }],
    });
    expect(svgOf(src)).toMatch(/^<svg style="--ursula-line:#0000ff;--ursula-fg:#00ff00" /);
    expect(checkReport(src, CHECK)).toContain("style: line 1: theme variable 'primaryColor' is not applied: not an opaque colour\n");
  });
});

describe('the line of a theme variable', () => {
  it('is the line inside themeVariables, not of the same key elsewhere in the front matter', () => {
    const src = "---\nconfig:\n  flowchart:\n    fontFamily: Arial\n  themeVariables:\n    fontFamily: Arial\n    xyChart:\n      titleColor: '#f00'\n    titleColor: '#0f0'\n---\nflowchart LR\n  A --> B";
    expect(themeColours(src).notes).toEqual([
      { line: 6, text: "theme variable 'fontFamily' is not applied" },
      { line: 8, text: "theme variable 'xyChart.titleColor' is not applied" },
      { line: 9, text: "theme variable 'titleColor' is not applied" },
    ]);
  });

  it('is the line of its directive when two directives name it', () => {
    const src = "%%{init: {'themeVariables': {'git0': '#f00'}}}%%\nflowchart LR\n  A --> B\n%%{init: {'themeVariables': {'git1': '#f00',\n  'git0': '#0f0'}}}%%";
    expect(themeColours(src).notes).toEqual([
      { line: 1, text: "theme variable 'git0' is not applied" },
      { line: 4, text: "theme variable 'git1' is not applied" },
      { line: 5, text: "theme variable 'git0' is not applied" },
    ]);
  });
});

describe('theme variables beside a preset', () => {
  it('win over the preset for the colours they name, in SVG and in PNG', () => {
    const src = front({ lineColor: '#d33' });
    const svg = svgOf(src, 'blueprint');
    expect(rootColours(svg)).toEqual({ line: '#dd3333' });
    // The preset still gives every other colour its value: without the root style it is the preset's own drawing.
    expect(svg.replace(/^<svg style="[^"]*" /, '<svg ').replace(/<title>[^<]*<\/title>/, '')).toBe(svgOf('flowchart LR\n  A[Start] -->|go| B{Ok?}', 'blueprint').replace(/<title>[^<]*<\/title>/, ''));
    const baked = bakeSvg(svg, 'light', 'blueprint');
    expect(baked).toMatch(/\.ursula-edge\{[^}]*stroke:#dd3333/);
    expect(bakeSvg(svgOf('flowchart LR\n  A[Start] -->|go| B{Ok?}', 'blueprint'), 'light', 'blueprint')).not.toContain('#dd3333');
  });
});
