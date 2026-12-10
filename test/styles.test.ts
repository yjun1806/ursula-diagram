import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkReport } from '../src/command/draw.ts';
import { COLORS } from '../src/render/colors.ts';
import { layout, parse, pixelRuler, selectFrontEnd, spansToAnsi, spansToSvg, styleDetails } from '../src/index.ts';
import { readDeclarations } from '../src/style/book.ts';
import { rootColours } from '../src/style/theme-variables.ts';
import { canonicalColour, contrast, contrastOnBand, paletteOf, readableOn, readColour, READABLE, textOnFill } from '../src/style/colour.ts';
import type { Rgba } from '../src/style/colour.ts';
import type { Layout, Styles } from '../src/types.ts';

const OFFICIAL = join(import.meta.dirname, '..', 'site', 'examples', 'official');
/** The diagram types drawn by the shared layout that read style lines. */
const TYPES = ['flowchart', 'swimlane', 'state', 'class', 'er', 'requirement', 'usecase'];
const STYLING = /^\s*(classDef|style|linkStyle|cssClass)\s|:::/m;

const styledExamples = (): Array<{ name: string; src: string }> =>
  TYPES.flatMap((type) =>
    readdirSync(join(OFFICIAL, type))
      .filter((f) => f.endsWith('.mmd'))
      .map((f) => ({ name: `${type}/${f}`, src: readFileSync(join(OFFICIAL, type, f), 'utf8') }))
      .filter((e) => STYLING.test(e.src)),
  );

const PRESETS_HERE = [undefined, 'monochrome', 'blueprint'] as const;
const svgOf = (src: string): string => selectFrontEnd(src).svg(src, {});
const textOf = (src: string, charset: 'unicode' | 'ascii' = 'unicode'): string => selectFrontEnd(src).textLines(src, 100, { charset }).join('\n');
const spansOf = (src: string) => selectFrontEnd(src).textSpans?.(src, 100, {}) ?? [];
const colour = (text: string): Rgba => readColour(text) as Rgba;
/** The inline styles of the elements of the node `id`, by class. */
const nodeStyles = (svg: string, id: string): Array<{ cls: string; style: string; band: boolean }> => {
  const group = new RegExp(`<g class="ursula-node[^"]*" data-node="${id}"[^>]*>(.*?)</g>`).exec(svg)?.[1] ?? '';
  return [...group.matchAll(/<\w+( data-on="band")? class="([^"]*)"(?: style="([^"]*)")?/g)].map((m) => ({ cls: m[2] ?? '', style: m[3] ?? '', band: m[1] !== undefined }));
};

describe('style values', () => {
  it('reads the six properties', () => {
    expect(readDeclarations('fill:#F9F,stroke:#333,stroke-width:4px,color:white,stroke-dasharray: 5 5,font-weight:bold').paint).toEqual({
      fill: '#ff99ff',
      stroke: '#333333',
      strokeWidth: 4,
      color: '#ffffff',
      dash: '5 5',
      bold: true,
    });
  });

  it('keeps a value with commas whole', () => {
    expect(readDeclarations('stroke-dasharray: 9,5,stroke-dashoffset: 900,fill:rgb(1, 2, 3)')).toEqual({
      paint: { dash: '9 5', fill: '#010203' },
      dropped: ["'stroke-dashoffset' is not applied"],
    });
    expect(readDeclarations('stroke-dasharray: 5\\,5').paint).toEqual({ dash: '5 5' });
  });

  it('names every other property and every value of another kind', () => {
    expect(readDeclarations('opacity:0.5,font-style:italic').dropped).toEqual(["'opacity' is not applied", "'font-style' is not applied"]);
    expect(readDeclarations('fill#969').dropped).toEqual(["'fill#969' is not applied: not a property and a value"]);
    expect(readDeclarations('stroke-width:2em').dropped).toEqual(["'stroke-width: 2em' is not applied: not a number of pixels"]);
    expect(readDeclarations('font-weight:heavy').dropped).toEqual(["'font-weight: heavy' is not applied: not a font weight"]);
  });

  it('takes nothing that is not a colour, a number or a dash list', () => {
    const hostile = [
      'fill:url(#a)',
      'fill:red;stroke:blue',
      'fill:"><script>alert(1)</script>',
      'stroke:expression(alert(1))',
      'color:var(--x)',
      'fill:red !important',
      'stroke-dasharray:5 5;fill:red',
      'stroke-width:4px;fill:red',
      "fill:red' onload='x",
      'fill:rgb(1,2,3);x',
    ];
    for (const body of hostile) {
      const { paint, dropped } = readDeclarations(body);
      expect(paint, body).toEqual({});
      expect(dropped.length, body).toBeGreaterThan(0);
    }
  });

  it('writes no text of a rejected value into the drawing', () => {
    const svg = svgOf('stateDiagram-v2\n  classDef a fill:url(#x);stroke:blue,color:"><script>\n  A:::a --> B');
    expect(svg).not.toMatch(/ style="/);
    expect(svg).not.toContain('script');
    expect(svg).not.toContain('url(#x)');
  });

  it('reads hex, named, rgb and hsl colours', () => {
    expect(readColour('#f00')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(readColour('#ff000080')?.a).toBeCloseTo(0.5, 2);
    expect(readColour('RebeccaPurple')).toEqual({ r: 102, g: 51, b: 153, a: 1 });
    expect(readColour('rgba(10, 20, 30, .5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(readColour('hsl(120, 100%, 25%)')).toEqual({ r: 0, g: 128, b: 0, a: 1 });
    for (const bad of ['none', 'currentColor', '#12', 'rgb(1,2)', 'hsl(1,2,3)', 'red blue', '']) expect(readColour(bad), bad).toBeUndefined();
  });

  // What a browser takes as a colour, and the colour it paints: `CSS.supports('fill', value)` and the computed colour
  // of Chrome for each notation. A notation a browser rejects falls back to the default face under a text chosen for
  // the colour that was meant.
  const NOTATIONS: Array<[string, string | undefined]> = [
    ['#f9f', '#ff99ff'],
    ['#1234', '#11223344'],
    ['#123456', '#123456'],
    ['#12345678', '#12345678'],
    ['#FFFFFFFF', '#ffffff'],
    ['Yellow', '#ffff00'],
    ['rgb(1,2,3)', '#010203'],
    ['RGB( 1 , 2 , 3 )', '#010203'],
    ['rgb(+1,2,3)', '#010203'],
    ['rgb(10%,20%,30%)', '#1a334d'],
    ['rgb(10%,20%,30%,50%)', '#1a334d80'],
    ['rgba(1,2,3,.5)', '#01020380'],
    ['rgb(1,2,3,150%)', '#010203'],
    ['rgb(1 2 3)', '#010203'],
    ['rgb(1  2\t3)', '#010203'],
    ['rgb(1 2 3 / 50%)', '#01020380'],
    ['rgb(1 2 3/0.5)', '#01020380'],
    ['rgb(10% 20% 30%)', '#1a334d'],
    ['rgb(10% 2 3)', '#1a0203'],
    ['rgb(1e2,0,0)', '#640000'],
    ['rgb(300,-5,0)', '#ff0000'],
    ['rgb(1.5,2.5,3.49)', '#020303'],
    ['rgb(49.8%,0%,0%)', '#7f0000'],
    ['rgb(0 0 0 / 33%)', '#00000054'],
    ['hsl(120,100%,25%)', '#008000'],
    ['hsl(120deg,100%,25%)', '#008000'],
    ['hsla(120,100%,25%,0.5)', '#00800080'],
    ['hsl(120 100% 25%)', '#008000'],
    ['hsl(120 100% 25% / .5)', '#00800080'],
    ['hsl(120 100 25)', '#008000'],
    ['hsl(0.5turn,100%,50%)', '#00ffff'],
    ['hsl(200grad 100% 50%)', '#00ffff'],
    ['hsl(-120,100%,25%)', '#000080'],
    ['hsl(480,100%,25%)', '#008000'],
    ['hsl(120,150%,25%)', '#008000'],
    ['hsl(210 50% 40%)', '#336699'],
    ['hsl(33.3 66.6% 44.4%)', '#bd7a26'],
    // Rejected by a browser.
    ['rgb(0%, 0, 0)', undefined],
    ['rgb(0 0, 0)', undefined],
    ['rgb(1 2 3, 0.5)', undefined],
    ['rgba(0,0,0 / 50%)', undefined],
    ['rgb(1,2,3/0.5)', undefined],
    ['rgb(0,0,1.)', undefined],
    ['rgb (1,2,3)', undefined],
    ['rgb(1,2,3,)', undefined],
    ['rgb(1,2)', undefined],
    ['hsl(120,100,25)', undefined],
    ['hsl(120%,100%,25%)', undefined],
    ['hsl(120deg 100% 25%, 0.5)', undefined],
    ['#12', undefined],
    ['#12345', undefined],
    ['#1234567', undefined],
    // A browser takes these; a drawing does not: they name no colour of their own.
    ['currentcolor', undefined],
    ['transparent', undefined],
    ['rgb(none 0 0)', undefined],
  ];

  it('takes the colour notations a browser takes, and no other', () => {
    for (const [notation, written] of NOTATIONS) expect(canonicalColour(notation), notation).toBe(written);
  });

  it('writes the colour it read, never the text of the source', () => {
    for (const [notation, written] of NOTATIONS) {
      for (const name of ['fill', 'stroke', 'color'] as const) {
        const { paint, dropped } = readDeclarations(`${name}:${notation}`);
        // `transparent` is `none` for a face and an outline.
        const expected = notation === 'transparent' && name !== 'color' ? 'none' : written;
        expect(paint[name], `${name}:${notation}`).toBe(expected);
        expect(dropped.length, `${name}:${notation}`).toBe(expected === undefined ? 1 : 0);
        // What is written is read back as the same colour.
        if (expected !== undefined && expected !== 'none') expect(canonicalColour(expected)).toBe(expected);
      }
    }
    const svg = svgOf('flowchart LR\n  A[Text] --> B\n  style A fill:rgb(0%, 0, 0)\n  style B fill:RGB( 0 , 0 , 0 ),stroke:Yellow');
    expect(nodeStyles(svg, 'A')).toEqual([{ cls: 'ursula-node-box', style: '', band: false }, { cls: 'ursula-node-title', style: '', band: false }]);
    expect(nodeStyles(svg, 'B')).toEqual([
      { cls: 'ursula-node-box', style: 'fill:#000000;stroke:#ffff00', band: false },
      { cls: 'ursula-node-title', style: 'fill:#efeeec;fill-opacity:1', band: false },
    ]);
    expect(checkReport('flowchart LR\n  A[Text] --> B\n  style A fill:rgb(0%, 0, 0)', CHECK)).toContain("style: line 3: 'fill: rgb(0%,0,0)' is not applied: not a colour");
  });
});

describe('text on a fill', () => {
  it('reaches the contrast of body text on every opaque fill', () => {
    const steps = [0, 51, 102, 119, 128, 136, 153, 204, 255];
    for (const r of steps) for (const g of steps) for (const b of steps) {
      const fill = { r, g, b, a: 1 };
      const text = readableOn(fill);
      expect(text, `${r},${g},${b}`).toBeDefined();
      expect(contrast(colour(text as string), fill), `${r},${g},${b}`).toBeGreaterThanOrEqual(READABLE);
    }
  });

  it('takes a text colour of the drawing where one reads, and black or white where neither does', () => {
    const [light, dark] = COLORS['fg'] as readonly [string, string];
    expect(readableOn(colour('#ffffff'))).toBe(light);
    expect(readableOn(colour('#102040'))).toBe(dark);
    // A fill of a middle lightness leaves both text colours of a drawing under 4.5.
    const middle = colour('#7a7a7a');
    expect(Math.max(contrast(colour(light), middle), contrast(colour(dark), middle))).toBeLessThan(READABLE);
    expect(['#000000', '#ffffff']).toContain(readableOn(middle));
  });

  it('passes on every text of every styled official example', () => {
    const examples = styledExamples();
    expect(examples.length).toBeGreaterThanOrEqual(25);
    let filled = 0;
    for (const { name, src } of examples) {
      const svg = svgOf(src);
      const json = selectFrontEnd(src).json(src, 'svg', {}) as Layout | { layout: Layout };
      const styles = ('layout' in json ? json.layout : json).styles as Styles | undefined;
      for (const [id, paint] of Object.entries(styles?.nodes ?? {})) {
        if (paint.fill === undefined || paint.fill === 'none' || paint.color !== undefined) continue;
        const fill = colour(paint.fill);
        const texts = nodeStyles(svg, id).filter((e) => /^ursula-(node-title|node-line|cell-|actor-name)/.test(e.cls) && !e.band);
        for (const t of texts) {
          const written = /fill:([^;]+)/.exec(t.style)?.[1];
          expect(written, `${name} ${id} ${t.cls}`).toBeDefined();
          expect(contrast(colour(written as string), fill), `${name} ${id} ${t.cls}`).toBeGreaterThanOrEqual(READABLE);
          filled++;
        }
      }
    }
    expect(filled).toBeGreaterThan(10);
  });
});

describe('text on a fill that lets the page show', () => {
  /** `top` over the opaque `under`, as a browser lays them. */
  const laid = (top: Rgba, under: Rgba): Rgba => ({ r: Math.round(top.r * top.a + under.r * (1 - top.a)), g: Math.round(top.g * top.a + under.g * (1 - top.a)), b: Math.round(top.b * top.a + under.b * (1 - top.a)), a: 1 });
  type Table = Record<string, readonly [string, string]>;
  /**
   * The least contrast of the texts of node `id` on its fill, over the faces of both schemes a box may stand on. A
   * text without a colour of its own has the one the style sheet gives it: a start box writes in the colour for its
   * accent face, a second line in the second text colour, and a start box and a decision draw the second line thin.
   */
  const measured = (svg: string, id: string, palette: Table, under: readonly string[]): number => {
    const role = new RegExp(`data-node="${id}"[^>]*? data-role="(\\w+)"`).exec(svg)?.[1];
    const parts = nodeStyles(svg, id);
    const fill = colour(/fill:([^;]+)/.exec(parts.find((e) => e.cls === 'ursula-node-box')?.style ?? '')?.[1] as string);
    const texts = parts.filter((e) => e.cls === 'ursula-node-title' || e.cls === 'ursula-node-line');
    expect(texts.length).toBeGreaterThan(0);
    const all = texts.flatMap((text) => {
      const written = /fill:([^;]+)/.exec(text.style)?.[1];
      const second = text.cls === 'ursula-node-line';
      const name = role === 'start' ? 'on-accent' : second && role !== 'decision' ? 'muted' : 'fg';
      const opacity = written === undefined && second && role !== undefined ? 0.8 : 1;
      return [0, 1].flatMap((mode) =>
        under.map((ground) => {
          const face = laid(fill, colour((palette[ground] as readonly [string, string])[mode] as string));
          return contrast(laid({ ...colour(written ?? ((palette[name] as readonly [string, string])[mode] as string)), a: opacity }, face), face);
        }),
      );
    });
    return Math.min(...all);
  };
  /** The faces a box may stand on: the face of a box, a band, the tints of a boundary, and the ground of the drawing or, where it paints none, the page. */
  const facesOf = (palette: Table): string[] => ['surface', 'lane', 'tint-outer', 'tint-inner', readColour(palette['bg']?.[0] ?? '')?.a === 1 ? 'bg' : 'paper'];
  /** The contrast the check names for the fill written on each line; a line it does not name is absent. */
  const reported = (src: string, preset?: 'monochrome' | 'blueprint'): Map<number, number> =>
    new Map(
      checkReport(src, { ...CHECK, ...(preset === undefined ? {} : { preset }) })
        .split('\n')
        .flatMap((l) => {
          const m = /^style: line (\d+): text on 'fill: [^']+' may be hard to read \(contrast ([\d.]+)\)$/.exec(l);
          return m === null ? [] : [[Number(m[1]), Number(m[2])] as const];
        }),
    );
  /** A start box with a second line, a plain box with one, a box with a name only, and a decision with a second line. */
  const BOXES = 'flowchart LR\n  S[Start<br>here] --> A[Read me<br>too]\n  A --> N[Name]\n  N --> D{Sure<br>really}';
  const IDS = ['S', 'A', 'N', 'D'];
  const styled = (fill: string): string => `${BOXES}\n${IDS.map((id) => `  style ${id} fill:${fill}`).join('\n')}`;
  const FIRST = BOXES.split('\n').length + 1;

  it('paints the fill as it is written and names the text that may be hard to read', () => {
    const src = 'flowchart LR\n  A[Read me] --> B\n  style A fill:#33336699';
    expect(nodeStyles(svgOf(src), 'A')[0]?.style).toBe('fill:#33336699');
    const lines = checkReport(src, CHECK).split('\n').filter((l) => l.startsWith('style: '));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^style: line 3: text on 'fill: #33336699' may be hard to read \(contrast \d\.\d\)$/);
    // An opaque fill and a fill with a text colour of the source are not named.
    expect(checkReport('flowchart LR\n  A --> B\n  style A fill:#333366\n  style B fill:#33336699,color:#fff', CHECK)).not.toContain('style:');
  });

  it('reaches the contrast of body text on every face the fill may stand on, or says in the check how far it stays under', () => {
    const steps = [0, 102, 204, 255];
    let named = 0;
    let kept = 0;
    let drawn = 0;
    for (const preset of PRESETS_HERE) {
      const palette = paletteOf(preset);
      for (const r of steps) for (const g of steps) for (const b of steps) for (const a of ['1a', '66', '99', 'cc']) {
        const fill = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}${a}`;
        const src = styled(fill);
        const svg = selectFrontEnd(src).svg(src, preset === undefined ? {} : { preset });
        const said = reported(src, preset);
        IDS.forEach((id, i) => {
          const least = measured(svg, id, palette, facesOf(palette));
          const told = said.get(FIRST + i);
          drawn++;
          if (!/fill:/.test(nodeStyles(svg, id).find((e) => e.cls === 'ursula-node-title')?.style ?? '')) kept++;
          if (told === undefined) expect(least, `${preset} ${fill} ${id}`).toBeGreaterThanOrEqual(READABLE);
          else {
            named++;
            expect(least, `${preset} ${fill} ${id}`).toBeLessThan(READABLE);
            // The check cuts the contrast to one decimal, so it never says more than there is.
            expect(least - told, `${preset} ${fill} ${id}`).toBeGreaterThanOrEqual(-1e-9);
            expect(least - told, `${preset} ${fill} ${id}`).toBeLessThan(0.1);
          }
        });
      }
    }
    expect(drawn).toBe(3 * 64 * 4 * 4);
    expect(named).toBeGreaterThan(0);
    expect(named).toBeLessThan(drawn);
    // A thin fill leaves the texts the colours of the drawing, which follow the scheme.
    expect(kept).toBeGreaterThan(0);
  });

  it('gives a start box a text of its own where the text for its accent face would not read', () => {
    // The text of a start box is dark in both schemes, for its pale accent face; on a thin fill over a dark page it could not be read.
    const src = styled('#3333661a');
    const svg = svgOf(src);
    expect(new RegExp('data-node="S"[^>]*? data-role="start"').test(svg)).toBe(true);
    expect(nodeStyles(svg, 'N').find((e) => e.cls === 'ursula-node-title')?.style).toBe('');
    expect(nodeStyles(svg, 'S').find((e) => e.cls === 'ursula-node-title')?.style).not.toBe('');
  });

  it('judges the fill on the faces the theme variables of the diagram set', () => {
    const src = '%%{init: {"themeVariables": {"primaryColor": "#ff00ff"}}}%%\nflowchart LR\n  subgraph S [Team]\n    A[Read me] --> B\n  end\n  style A fill:#00400080';
    const svg = svgOf(src);
    const palette = paletteOf(undefined, rootColours(svg));
    const least = measured(svg, 'A', palette, facesOf(palette));
    const said = reported(src).get(6);
    // No text reaches the contrast of body text on a half green over fuchsia and over the pale ground: the check says so.
    expect(said).toBeDefined();
    expect(least - (said as number)).toBeGreaterThanOrEqual(-1e-9);
    expect(least - (said as number)).toBeLessThan(0.1);
    // The best there is, not the 1.8 of a text chosen for the plain faces of a drawing.
    expect(least).toBeGreaterThan(2.9);
  });

  it('never chooses a text that reads worse than the colour of the drawing, black or white', () => {
    for (const preset of PRESETS_HERE) {
      const palette = paletteOf(preset);
      for (const fill of [colour('#33336699'), colour('#00400080'), colour('#ffffff1a'), colour('#808080cc'), colour('#0000ff66')]) {
        const choice = textOnFill(fill, palette);
        for (const other of ['#000000', '#ffffff']) {
          const least = Math.min(...[0, 1].flatMap((mode) => facesOf(palette).map((name) => contrast(colour(other), laid(fill, colour((palette[name] as readonly [string, string])[mode] as string))))));
          expect(choice.contrast).toBeGreaterThanOrEqual(Math.min(least, READABLE) - 0.001);
        }
      }
    }
  });
});

describe('styles in SVG', () => {
  const FLOW = 'flowchart LR\n  id1(Start)-->id2(Stop)\n  style id1 fill:#f9f,stroke:#333,stroke-width:4px\n  style id2 fill:#bbf,stroke:#f66,stroke-width:2px,color:#fff,stroke-dasharray: 5 5';

  it('writes the styles of a node on its outline and its text', () => {
    const svg = svgOf(FLOW);
    expect(nodeStyles(svg, 'id1')).toEqual([
      { cls: 'ursula-node-box', style: 'fill:#ff99ff;stroke:#333333;stroke-width:4', band: false },
      { cls: 'ursula-node-title', style: 'fill:#201f1e;fill-opacity:1', band: false },
    ]);
    expect(nodeStyles(svg, 'id2')).toEqual([
      { cls: 'ursula-node-box', style: 'fill:#bbbbff;stroke:#ff6666;stroke-width:2;stroke-dasharray:5 5', band: false },
      { cls: 'ursula-node-title', style: 'fill:#ffffff;fill-opacity:1', band: false },
    ]);
  });

  it('leaves a drawing without style lines as it was', () => {
    const plain = svgOf('flowchart LR\n  id1(Start)-->id2(Stop)');
    expect(plain).not.toMatch(/ style="/);
    expect(plain).not.toContain('data-on=');
    // A style line changes nothing but the inline styles.
    expect(svgOf(FLOW).replace(/ style="[^"]*"/g, '')).toBe(plain);
  });

  it('applies classDef, class, ::: and the default class, a direct style last', () => {
    const src = 'flowchart LR\n  A:::warm --> B --> C\n  classDef default stroke:#00f\n  classDef warm fill:#f96,font-weight:bold\n  classDef cold fill:#ccf\n  class B,C cold\n  style C fill:#fff';
    const l = layout(parse(src), pixelRuler());
    expect(l.styles?.nodes).toEqual({ A: { stroke: '#0000ff', fill: '#ff9966', bold: true }, B: { stroke: '#0000ff', fill: '#ccccff' }, C: { stroke: '#0000ff', fill: '#ffffff' } });
    expect(nodeStyles(svgOf(src), 'A')[1]?.style).toBe('fill:#201f1e;fill-opacity:1;font-weight:700');
  });

  it('applies linkStyle by the number of a link, counting every link of a line with &', () => {
    const src = 'flowchart LR\n  A & B --> C\n  C -- done --> D\n  linkStyle 1 stroke:#f00,stroke-width:3px\n  linkStyle 2 stroke:blue,color:green,font-weight:bold,stroke-dasharray:4 2\n  linkStyle 9 stroke:red\n  linkStyle default fill:none';
    const l = layout(parse(src), pixelRuler());
    expect(l.styles?.edges).toEqual({ 1: { stroke: '#ff0000', strokeWidth: 3 }, 2: { stroke: '#0000ff', color: '#008000', bold: true, dash: '4 2' } });
    expect(l.edges[1]).toMatchObject({ from: 'B', to: 'C' });
    expect(l.styles?.notes).toEqual([{ line: 6, text: 'no link 9 to style' }]);
    const svg = svgOf(src);
    expect(svg).toMatch(/<path class="ursula-edge ursula-edge--normal" style="stroke:#ff0000;stroke-width:3" data-style="normal" data-from="B" data-to="C" d="[^"]*" marker-end="url\(#ursula-arrow-c0\)"/);
    // The arrowhead of a styled line is a marker of its own in the colour of the line.
    expect(svg).toContain('<marker id="ursula-arrow-c0"');
    expect(svg).toMatch(/<marker id="ursula-arrow-c1"[^>]*><path class="ursula-arrow" style="fill:#0000ff"/);
    expect(svg).toMatch(/<text class="ursula-edge-label" style="fill:#008000;fill-opacity:1;font-weight:700"/);
  });

  it('lays linkStyle default under the style of a numbered link, wherever each is written', () => {
    // Mermaid keeps the default style apart from the style of each link (`updateLink`) and writes the default first
    // and the link's own after it, so the link's own wins whatever the order of the two lines:
    // https://github.com/mermaid-js/mermaid/blob/63a2130830cc3e3028b2aa75decd04964d93fb2c/packages/shared/src/parser/flow-model.ts#L336-L348
    // https://github.com/mermaid-js/mermaid/blob/63a2130830cc3e3028b2aa75decd04964d93fb2c/packages/diagram-flowchart/src/render/prepare.ts#L407-L412
    const edgesOf = (lines: string): unknown => layout(parse(`flowchart LR\n  A --> B --> C\n${lines}`), pixelRuler()).styles?.edges;
    const both = { 0: { stroke: '#ff0000', strokeWidth: 3 }, 1: { stroke: '#0000ff', strokeWidth: 3 } };
    expect(edgesOf('  linkStyle 0 stroke:#f00\n  linkStyle default stroke:#00f,stroke-width:3px')).toEqual(both);
    expect(edgesOf('  linkStyle default stroke:#00f,stroke-width:3px\n  linkStyle 0 stroke:#f00')).toEqual(both);
    // Each is one style, the last one written: a later line replaces the earlier one and does not add to it.
    expect(edgesOf('  linkStyle default stroke:#00f,stroke-width:3px\n  linkStyle default stroke:#0f0')).toEqual({ 0: { stroke: '#00ff00' }, 1: { stroke: '#00ff00' } });
    expect(edgesOf('  linkStyle 0 stroke:#f00,stroke-width:3px\n  linkStyle 0,1 stroke-dasharray:4 2')).toEqual({ 0: { dash: '4 2' }, 1: { dash: '4 2' } });
  });

  it('says that a line has no face to fill', () => {
    const l = layout(parse('flowchart LR\n  A --> B\n  linkStyle 0 fill:#f00,stroke:#0f0'), pixelRuler());
    expect(l.styles).toEqual({ nodes: {}, edges: { 0: { stroke: '#00ff00' } }, notes: [{ line: 3, text: "'fill' is not applied to a line" }] });
  });

  it('styles a line by its id, and a subgraph', () => {
    const src = 'flowchart LR\n  subgraph one [One]\n    A e1@--> B\n  end\n  B --> C\n  classDef hot stroke:#d33\n  class e1 hot\n  style one fill:#102040,stroke:#f00';
    const svg = svgOf(src);
    expect(svg).toMatch(/style="stroke:#dd3333" data-style="normal" data-from="A" data-to="B" d="[^"]*" marker-end="url\(#ursula-arrow-c0\)"/);
    expect(svg).toMatch(/<rect class="ursula-lane[^"]*" style="fill:#102040;stroke:#ff0000"/);
    // The name of the band stands on the fill: it takes the text colour that reads there.
    expect(svg).toMatch(/<text class="ursula-lane-label" style="fill:#efeeec;fill-opacity:1"/);
  });

  it('keeps the head band of a divided box, and the colour of the name on it', () => {
    const src = 'classDiagram\n  class Animal:::dark {\n    +int age\n  }\n  classDef dark fill:#102040';
    const parts = nodeStyles(svgOf(src), 'Animal');
    expect(parts.find((e) => e.cls === 'ursula-head-band')).toEqual({ cls: 'ursula-head-band', style: '', band: false });
    expect(parts.find((e) => e.cls === 'ursula-cell-title')).toEqual({ cls: 'ursula-cell-title', style: '', band: true });
    expect(parts.find((e) => e.cls === 'ursula-cell-body')).toEqual({ cls: 'ursula-cell-body', style: 'fill:#efeeec;fill-opacity:1', band: false });
  });

  it('draws every styled official example with a style of its own', () => {
    for (const { name, src } of styledExamples()) {
      const json = selectFrontEnd(src).json(src, 'svg', {}) as Layout | { layout: Layout };
      const styles = ('layout' in json ? json.layout : json).styles;
      expect(styles, name).toBeDefined();
      const painted = Object.keys(styles?.nodes ?? {}).length + Object.keys(styles?.edges ?? {}).length;
      // An example that only defines classes, or names one that is not defined, paints nothing.
      if (painted > 0) expect(svgOf(src), name).toMatch(/ style="/);
      else expect(svgOf(src), name).not.toMatch(/ style="/);
    }
  });
});

describe('styles in a terminal', () => {
  const STYLED = 'flowchart LR\n  A[Start] --> B[Work] --> C[Stop]\n  classDef hot fill:#f96\n  class B hot\n  style C stroke:#f00';
  const PLAIN = 'flowchart LR\n  A[Start] --> B[Work] --> C[Stop]';

  it('draws the name of a styled box bold and in the accent', () => {
    const tones = spansOf(STYLED).flat().filter((s) => /Start|Work|Stop/.test(s.text)).map((s) => [s.text, s.tone]);
    expect(tones).toEqual([['Start', 'bold'], ['Work', 'accent-bold'], ['Stop', 'accent-bold']]);
    expect(spansOf(STYLED).map(spansToAnsi).join('\n')).toContain('\u001b[1;36mWork\u001b[0m');
    expect(spansOf(PLAIN).flat().some((s) => s.tone === 'accent-bold')).toBe(false);
  });

  it('changes no character: the drawing equals the one without the style lines, in ASCII byte for byte', () => {
    expect(textOf(STYLED)).toBe(textOf(PLAIN));
    expect(textOf(STYLED, 'ascii')).toBe(textOf(PLAIN, 'ascii'));
    expect(Buffer.from(textOf(STYLED, 'ascii')).equals(Buffer.from(textOf(PLAIN, 'ascii')))).toBe(true);
  });

  it('holds for every styled official example with its style lines taken out', () => {
    for (const { name, src } of styledExamples()) {
      const bare = src
        .split('\n')
        .map((row) => (/^\s*(classDef|style|linkStyle|cssClass)\s|^\s*class\s+[\w, ]+\s+[\w,]+;?\s*$/.test(row) && !/^\s*class\s+\w+\s*$/.test(row) ? '' : row))
        .join('\n');
      expect(textOf(src, 'ascii'), name).toBe(textOf(bare, 'ascii'));
    }
  });

  it('writes the rule of the accent in bold into a terminal SVG only when a name has it', () => {
    const svg = (src: string): string => spansToSvg(spansOf(src));
    expect(svg(STYLED)).toContain('.ursula-tt--accent-bold{');
    expect(svg(PLAIN)).not.toContain('accent-bold');
  });
});

describe('the check', () => {
  it('names each style that was not applied, with its line', () => {
    const src = 'flowchart LR\n  A:::x --> B\n  classDef x fill:#f96,opacity:0.5\n  style B font-style:italic,fill:url(#a)\n  class C x\n  linkStyle 0 interpolate basis stroke:red';
    expect(checkReport(src, { format: 'check', legend: true, color: false, check: false, fix: false }).split('\n').filter((l) => l.startsWith('style: '))).toEqual([
      "style: line 3: 'opacity' is not applied",
      "style: line 4: 'font-style' is not applied",
      "style: line 4: 'fill: url(#a)' is not applied: not a colour",
      "style: line 5: nothing named 'C' to style",
      "style: line 6: 'interpolate' is not applied",
    ]);
  });

  it('counts the lines past the first five', () => {
    const notes = Array.from({ length: 8 }, (_, i) => ({ line: i + 1, text: "'opacity' is not applied" }));
    expect(styleDetails(notes)).toHaveLength(6);
    expect(styleDetails(notes)[5]).toBe('style: … and 3 more');
    expect(styleDetails(undefined)).toEqual([]);
  });

  it('reports beside a terminal drawing and for a use case diagram too', () => {
    const req = { format: 'text' as const, legend: true, color: false, check: true, fix: false, width: 100 };
    expect(checkReport('stateDiagram-v2\n  classDef a font-style:italic\n  A:::a --> B', req, true)).toContain("style: line 2: 'font-style' is not applied");
    expect(checkReport('usecase-beta\nactor A:::x\nA --> B\nclassDef x fill:#f96', { ...req, format: 'check' })).toContain("style: line 2: 'fill' is not applied to an actor");
  });

  it('says nothing for a drawing whose styles are all applied', () => {
    expect(checkReport('flowchart LR\n  A --> B\n  style A fill:#f96', { format: 'check', legend: true, color: false, check: false, fix: false })).not.toContain('style:');
  });
});

describe('a text on a band of a styled box', () => {
  const bands = (COLORS['lane'] as readonly [string, string]).map(colour);
  const own = (COLORS['fg'] as readonly [string, string]).map(colour);

  it('keeps the colour of the band text when the colour of the source does not read on the band', () => {
    // White on the light band of the head: the name keeps its own colour, the members on the fill take the white.
    const src = 'classDiagram\n  class Mineral:::styleClass {\n    +int hardness\n  }\n  classDef styleClass fill:#bbf,color:#fff,font-weight:bold';
    const parts = nodeStyles(svgOf(src), 'Mineral');
    expect(parts.find((e) => e.cls === 'ursula-cell-title')).toEqual({ cls: 'ursula-cell-title', style: 'font-weight:700', band: true });
    expect(parts.find((e) => e.cls === 'ursula-cell-body')?.style).toBe('fill:#ffffff;fill-opacity:1;font-weight:700');
  });

  const BANDED = 'classDiagram\n  class Mineral:::x {\n    +int hardness\n  }\n  classDef x color:#c00000';
  const bandLines = (src: string, preset?: 'monochrome' | 'blueprint'): string[] =>
    checkReport(src, { ...CHECK, ...(preset === undefined ? {} : { preset }) }).split('\n').filter((l) => l.includes('head band'));

  it('says in the check that the name on the band does not take the colour, and how far the colour stays under', () => {
    // One SVG serves the light and the dark scheme, and no colour reaches 4.5:1 on a light band and on a dark one.
    const parts = nodeStyles(svgOf(BANDED), 'Mineral');
    expect(parts.find((e) => e.cls === 'ursula-cell-title')).toEqual({ cls: 'ursula-cell-title', style: '', band: true });
    expect(parts.find((e) => e.cls === 'ursula-cell-body')?.style).toBe('fill:#c00000;fill-opacity:1');
    const least = Math.min(...bands.map((band) => contrast(colour('#c00000'), band)));
    expect(bandLines(BANDED)).toEqual([`style: line 5: 'color' is not used on the head band (contrast ${(Math.floor(least * 10) / 10).toFixed(1)})`]);
    for (const preset of ['monochrome', 'blueprint'] as const) expect(bandLines(BANDED, preset)).toHaveLength(1);
    // No colour at all reads on both bands, with the plain colours or a preset: every lightness stays under.
    for (const preset of PRESETS_HERE) {
      for (let v = 0; v < 256; v++) expect(contrastOnBand({ r: v, g: v, b: v, a: 1 }, paletteOf(preset))).toBeLessThan(READABLE);
    }
    // A box without a band, and a box whose band text keeps no colour of the source, have nothing to say.
    expect(bandLines('flowchart LR\n  A --> B\n  style A color:#c00000')).toEqual([]);
    expect(bandLines('classDiagram\n  class Mineral:::x {\n    +int hardness\n  }\n  classDef x fill:#102040')).toEqual([]);
  });

  it('takes the colour on the band where the diagram fixes the band to one colour and the colour reads on it', () => {
    // With a primaryColor the band is the same in both schemes, so a colour can read on it.
    const themed = `%%{init: {"themeVariables": {"primaryColor": "#102040"}}}%%\n${BANDED.replace('#c00000', '#ffd600')}`;
    const svg = svgOf(themed);
    const band = colour(rootColours(svg)['lane'] as string);
    expect(contrast(colour('#ffd600'), band)).toBeGreaterThanOrEqual(READABLE);
    expect(nodeStyles(svg, 'Mineral').find((e) => e.cls === 'ursula-cell-title')).toEqual({ cls: 'ursula-cell-title', style: 'fill:#ffd600;fill-opacity:1', band: true });
    expect(bandLines(themed)).toEqual([]);
    // A colour that does not read on that band is still left out, and named.
    const dim = themed.replace('#ffd600', '#203050');
    expect(nodeStyles(svgOf(dim), 'Mineral').find((e) => e.cls === 'ursula-cell-title')?.style).toBe('');
    expect(bandLines(dim)).toHaveLength(1);
  });

  it('reads on the band in the light and in the dark scheme in every styled official example', () => {
    expect(contrast(own[0] as Rgba, bands[0] as Rgba)).toBeGreaterThanOrEqual(READABLE);
    expect(contrast(own[1] as Rgba, bands[1] as Rgba)).toBeGreaterThanOrEqual(READABLE);
    let seen = 0;
    for (const { name, src } of styledExamples()) {
      for (const m of svgOf(src).matchAll(/<text data-on="band" class="[^"]*"(?: style="([^"]*)")?/g)) {
        seen++;
        const written = /fill:([^;]+)/.exec(m[1] ?? '')?.[1];
        // Without a colour of its own the text has the colour of the drawing, which reads on the band of each scheme.
        if (written === undefined) continue;
        for (const band of bands) expect(contrast(colour(written), band), `${name} ${written}`).toBeGreaterThanOrEqual(READABLE);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });
});

describe('a style line that leaves a quote open', () => {
  it('ends with its line', () => {
    const src = 'flowchart LR\n  A --> B\n  style B color:"><x\n  B --> C\n  C --> D["a\nb"]';
    const graph = parse(src);
    expect(graph.nodes.map((n) => n.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(graph.styles?.notes).toEqual([{ line: 3, text: `'color: "><x' is not applied: not a colour` }]);
  });
});

describe('a style line that leaves a quote open, in every diagram that takes style lines', () => {
  /** A source whose style line (on `line`) leaves a quote open, and a word that is drawn from a line after it. */
  const CASES: Array<{ type: string; src: string; line: number; after: string }> = [
    { type: 'flowchart', src: 'flowchart LR\n  A --> B\n  style B fill:"red\n  B --> Later', line: 3, after: 'Later' },
    { type: 'flowchart classDef', src: 'flowchart LR\n  A --> B\n  classDef x fill:"red\n  B --> Later', line: 3, after: 'Later' },
    { type: 'swimlane', src: 'swimlane-beta LR\n  subgraph a[Alpha]\n    A --> B\n  end\n  style B fill:"red\n  B --> Later', line: 5, after: 'Later' },
    { type: 'state', src: 'stateDiagram-v2\n  A --> B\n  classDef x fill:"red\n  B --> Later', line: 3, after: 'Later' },
    { type: 'state style', src: 'stateDiagram-v2\n  A --> B\n  style B fill:"red\n  B --> Later', line: 3, after: 'Later' },
    { type: 'class', src: 'classDiagram\n  class A\n  style A fill:"red\n  class Later', line: 3, after: 'Later' },
    { type: 'class classDef', src: 'classDiagram\n  class A\n  classDef x fill:"red\n  class Later', line: 3, after: 'Later' },
    { type: 'er', src: 'erDiagram\n  A ||--o{ B : has\n  style A fill:"red\n  B ||--o{ Later : has', line: 3, after: 'Later' },
    { type: 'er classDef', src: 'erDiagram\n  A ||--o{ B : has\n  classDef x fill:"red\n  B ||--o{ Later : has', line: 3, after: 'Later' },
    { type: 'requirement', src: 'requirementDiagram\n  requirement A {\n    id: 1\n  }\n  style A fill:"red\n  element Later {\n    type: x\n  }', line: 5, after: 'Later' },
    { type: 'requirement classDef', src: 'requirementDiagram\n  requirement A {\n    id: 1\n  }\n  classDef x fill:"red\n  element Later {\n    type: x\n  }', line: 5, after: 'Later' },
    { type: 'usecase', src: 'usecase-beta\nactor A\nB("x")\nA --> B\nstyle B fill:"red\nA --> Later', line: 5, after: 'Later' },
    { type: 'usecase classDef', src: 'usecase-beta\nactor A\nB("x")\nclassDef x fill:"red\nA --> B\nA --> Later', line: 4, after: 'Later' },
    { type: 'block', src: 'block\n  A B\n  style A fill:"red\n  Later', line: 3, after: 'Later' },
    { type: 'block classDef', src: 'block\n  A B\n  classDef x fill:"red\n  Later', line: 3, after: 'Later' },
    { type: 'treemap', src: 'treemap-beta\n"Main"\n    "A": 20\nclassDef x fill:"red\n    "Later": 5', line: 4, after: 'Later' },
    { type: 'quadrant', src: 'quadrantChart\n  A: [0.2, 0.2]\n  classDef x color: "red\n  Later: [0.6, 0.6]', line: 3, after: 'Later' },
    { type: 'venn', src: 'venn-beta\n  set A\n  set B\n  style A fill:"red\n  set Later', line: 4, after: 'Later' },
  ];

  it.each(CASES)('$type: ends the style with its line, draws what follows and names the style in the check', ({ src, line, after }) => {
    const svg = svgOf(src);
    expect(svg).toContain(`>${after}<`);
    expect(svg).not.toContain('"red');
    const notes = checkReport(src, CHECK).split('\n').filter((l) => l.startsWith(`style: line ${line}: `));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/"red' is not applied: not a colour$/);
    expect(textOf(src)).toContain(after);
  });
});

describe('styles in the diagrams drawn as scenes', () => {
  const SCENE_TYPES = ['block', 'treemap', 'quadrant-chart', 'venn', 'mindmap', 'tree-view'];
  const examples = SCENE_TYPES.flatMap((type) =>
    readdirSync(join(OFFICIAL, type))
      .filter((f) => f.endsWith('.mmd'))
      .map((f) => ({ name: `${type}/${f}`, src: readFileSync(join(OFFICIAL, type, f), 'utf8') })),
  );
  const styled = examples.filter((e) => /^\s*(classDef|style|class)\s|:::/m.test(e.src));
  type Item = { kind: string; paint?: { fill?: string; color?: string }; data?: Record<string, string> };
  const itemsOf = (src: string): Item[] => (selectFrontEnd(src).json(src, 'svg', {}) as { scene: { items: Item[] } }).scene.items;
  const stylesOf = (src: string): Styles | undefined => (selectFrontEnd(src).json(src, 'svg', {}) as { styles?: Styles }).styles;

  it('finds the styled official examples', () => {
    expect(styled.map((e) => e.name.replace(/^(.*\/\d+).*$/, '$1'))).toEqual([
      'block/01', 'block/23', 'block/24', 'block/25', 'block/26', 'block/27', 'block/29', 'block/30',
      'treemap/03', 'treemap/04', 'quadrant-chart/03', 'venn/08', 'mindmap/13', 'tree-view/02', 'tree-view/04', 'tree-view/10',
    ]);
  });

  it('leaves an example without a style line without an inline style', () => {
    for (const { name, src } of examples) if (!styled.some((e) => e.name === name)) expect(svgOf(src), name).not.toContain(' style="');
  });

  it('writes the styles of a block on its outline, and a text colour that reads on its fill', () => {
    const svg = svgOf('block\n  A space B\n  A-->B\n  classDef blue fill:#6e6ce6,stroke:#333,stroke-width:4px;\n  class A blue\n  style B fill:#bbf,stroke:#f66,stroke-width:2px,color:#fff,stroke-dasharray: 5 5');
    expect(svg).toMatch(/<rect class="ursula-box[^"]*" style="fill:#6e6ce6;stroke:#333333;stroke-width:4"[^>]*data-block="A"/);
    expect(svg).toMatch(/<text class="ursula-name[^"]*" style="fill:#000000;fill-opacity:1"[^>]*>A</);
    expect(svg).toMatch(/<rect class="ursula-box[^"]*" style="fill:#bbbbff;stroke:#ff6666;stroke-width:2;stroke-dasharray:5 5"[^>]*data-block="B"/);
    expect(svg).toMatch(/<text class="ursula-name[^"]*" style="fill:#ffffff;fill-opacity:1"[^>]*>B</);
  });

  it('gives the marks of a block the colour of its outline, not its fill', () => {
    const svg = svgOf('block\n  A[["Sub"]]\n  style A fill:#102040,stroke:#f66');
    expect(svg).toMatch(/<rect class="ursula-box[^"]*" style="fill:#102040;stroke:#ff6666"/);
    expect([...svg.matchAll(/<path class="ursula-rule" style="([^"]*)"/g)].map((m) => m[1])).toEqual(['stroke:#ff6666', 'stroke:#ff6666']);
  });

  it('colours the tiles under a treemap group that carries a class', () => {
    const src = 'treemap-beta\n"Main"\n    "A": 20\n    "B":::important\n        "B1": 10\n        "B2": 15:::other\n\nclassDef important fill:#f96,stroke:#333,stroke-width:2px;\nclassDef other fill:#102040';
    const tiles = [...svgOf(src).matchAll(/<rect class="ursula-tile[^"]*"(?: style="([^"]*)")?[^>]*data-label="([^"]*)"/g)].map((m) => [m[2], m[1] ?? '']);
    expect(tiles).toEqual([
      ['A', ''],
      ['B1', 'fill:#ff9966;stroke:#333333;stroke-width:2'],
      ['B2', 'fill:#102040;stroke:#333333;stroke-width:2'],
    ]);
  });

  it('writes the colour and the outline of a quadrant point on its dot', () => {
    const src = 'quadrantChart\n  A: [0.2, 0.2] color: #ff3300, stroke-color: teal, stroke-width: 3px\n  B:::k: [0.6, 0.6]\n  C:::none: [0.8, 0.2] color: url(#a)\n  classDef k color: #109060, stroke-width: 2em';
    const svg = svgOf(src);
    expect(svg).toMatch(/<circle class="ursula-series-\d--dot" style="fill:#ff3300;stroke:#008080;stroke-width:3"/);
    expect(svg).toMatch(/<circle class="ursula-series-\d--dot" style="fill:#109060"/);
    expect(stylesOf(src)?.notes).toEqual([
      { line: 4, text: "'color: url(#a)' is not applied: not a colour" },
      { line: 4, text: "class 'none' is not defined" },
      { line: 5, text: "'stroke-width: 2em' is not applied: not a number of pixels" },
    ]);
  });

  it('reaches the contrast of body text on every filled face of the styled official examples', () => {
    let checked = 0;
    for (const { name, src } of styled) {
      const items = itemsOf(src);
      items.forEach((face, i) => {
        if (face.kind === 'text' || face.paint?.fill === undefined || face.paint.fill === 'none' || name.startsWith('venn') || name.startsWith('quadrant')) return;
        // The texts of a block carry its id; the texts of a tile follow it.
        const block = face.data?.['block'];
        const after = items.slice(i + 1);
        const texts = block !== undefined ? items.filter((t) => t.kind === 'text' && t.data?.['block'] === block) : after.slice(0, Math.max(0, after.findIndex((t) => t.kind !== 'text')));
        for (const t of texts) {
          expect(t.paint?.color, `${name} ${block ?? face.data?.['label']}`).toBeDefined();
          if (styleSaysColour(src, t.paint?.color as string)) continue;
          expect(contrast(colour(t.paint?.color as string), colour(face.paint?.fill as string)), `${name} ${block ?? face.data?.['label']}`).toBeGreaterThanOrEqual(READABLE);
          checked++;
        }
      });
    }
    expect(checked).toBeGreaterThanOrEqual(10);
  });

  it('keeps the words of a venn set readable on its thin fill in both schemes', () => {
    // The circle is drawn at a quarter of its colour: the page shows through, so each scheme is judged on its own page.
    const surfaces = (COLORS['surface'] as readonly [string, string]).map(colour);
    const own = (COLORS['fg'] as readonly [string, string]).map(colour);
    const under = (fill: Rgba, page: Rgba): Rgba => ({ r: Math.round(fill.r * 0.24 + page.r * 0.76), g: Math.round(fill.g * 0.24 + page.g * 0.76), b: Math.round(fill.b * 0.24 + page.b * 0.76), a: 1 });
    for (const fill of ['#ff6b6b', '#000000', '#ffffff', '#0000ff', '#7a7a7a', '#ffd600']) {
      const svg = svgOf(`venn-beta\n  set A["Alpha"]\n  set B["Beta"]\n  style A fill:${fill}`);
      expect(svg).toContain(`<circle class="ursula-series-1--overlap" style="fill:${fill}"`);
      const written = /<text class="ursula-name[^"]*" style="fill:([^;]+);fill-opacity:1"[^>]*>Alpha</.exec(svg)?.[1];
      surfaces.forEach((page, i) => {
        const text = written === undefined ? (own[i] as Rgba) : colour(written);
        expect(contrast(text, under(colour(fill), page as Rgba)), `${fill} scheme ${i}`).toBeGreaterThanOrEqual(READABLE);
      });
    }
  });

  it('lists every class a mindmap and a tree view cannot apply', () => {
    expect(checkReport('mindmap\n    Root\n        A[A]\n        :::urgent large\n        B(B):::warm', CHECK)).toBe(
      "no checks for this kind of diagram\nstyle: line 4: class 'urgent' is not defined\nstyle: line 4: class 'large' is not defined\nstyle: line 5: class 'warm' is not defined\n",
    );
    expect(checkReport('treeView-beta\n    src/\n        App.tsx :::highlight\n        index.js :::faded', CHECK)).toBe("no checks for this kind of diagram\nstyle: line 4: class 'faded' is not defined\n");
  });

  it('shows a styled name in bold and in the accent tone, and leaves the characters as they are', () => {
    const cases: Array<[string, string]> = [
      ['block\n  A space B\n  A-->B\n  style B fill:#bbf', 'B'],
      ['treemap-beta\n"Main"\n    "A": 20\n    "B": 5:::hot\nclassDef hot fill:#f96', 'B'],
      ['quadrantChart\n  A: [0.2, 0.2]\n  B: [0.6, 0.6] color: #ff3300', 'B'],
      ['venn-beta\n  set A\n  set B\n  style B fill:#ff6b6b', 'B'],
    ];
    for (const [src, name] of cases) {
      const tones = spansOf(src).flat().filter((s) => s.tone === 'accent-bold').map((s) => s.text.trim());
      expect(tones, src).toEqual([name]);
      const plain = src.split('\n').filter((l) => !/^\s*(style|classDef)\s/.test(l)).join('\n').replace(/:::hot| color: #ff3300/, '');
      for (const charset of ['unicode', 'ascii'] as const) expect(textOf(src, charset), src).toBe(textOf(plain, charset));
    }
  });
});

const CHECK = { format: 'check' as const, legend: true, color: false, check: false, fix: false };

/** Whether the source itself gives `value` as a text colour: such a text is the author's to answer for. */
function styleSaysColour(src: string, value: string): boolean {
  return [...src.matchAll(/color:\s*([^,;\s]+)/g)].some((m) => canonicalColour(m[1] ?? '') === value);
}
