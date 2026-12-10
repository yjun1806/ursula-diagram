import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkReport } from '../src/command/draw.ts';
import { COLORS } from '../src/render/colors.ts';
import { layout, parse, pixelRuler, selectFrontEnd, spansToAnsi, spansToSvg, styleDetails } from '../src/index.ts';
import { readDeclarations } from '../src/style/book.ts';
import { contrast, readableOn, readColour, READABLE } from '../src/style/colour.ts';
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
      fill: '#f9f',
      stroke: '#333',
      strokeWidth: 4,
      color: 'white',
      dash: '5 5',
      bold: true,
    });
  });

  it('keeps a value with commas whole', () => {
    expect(readDeclarations('stroke-dasharray: 9,5,stroke-dashoffset: 900,fill:rgb(1, 2, 3)')).toEqual({
      paint: { dash: '9 5', fill: 'rgb(1,2,3)' },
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

describe('styles in SVG', () => {
  const FLOW = 'flowchart LR\n  id1(Start)-->id2(Stop)\n  style id1 fill:#f9f,stroke:#333,stroke-width:4px\n  style id2 fill:#bbf,stroke:#f66,stroke-width:2px,color:#fff,stroke-dasharray: 5 5';

  it('writes the styles of a node on its outline and its text', () => {
    const svg = svgOf(FLOW);
    expect(nodeStyles(svg, 'id1')).toEqual([
      { cls: 'ursula-node-box', style: 'fill:#f9f;stroke:#333;stroke-width:4', band: false },
      { cls: 'ursula-node-title', style: 'fill:#201f1e;fill-opacity:1', band: false },
    ]);
    expect(nodeStyles(svg, 'id2')).toEqual([
      { cls: 'ursula-node-box', style: 'fill:#bbf;stroke:#f66;stroke-width:2;stroke-dasharray:5 5', band: false },
      { cls: 'ursula-node-title', style: 'fill:#fff;fill-opacity:1', band: false },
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
    expect(l.styles?.nodes).toEqual({ A: { stroke: '#00f', fill: '#f96', bold: true }, B: { stroke: '#00f', fill: '#ccf' }, C: { stroke: '#00f', fill: '#fff' } });
    expect(nodeStyles(svgOf(src), 'A')[1]?.style).toBe('fill:#201f1e;fill-opacity:1;font-weight:700');
  });

  it('applies linkStyle by the number of a link, counting every link of a line with &', () => {
    const src = 'flowchart LR\n  A & B --> C\n  C -- done --> D\n  linkStyle 1 stroke:#f00,stroke-width:3px\n  linkStyle 2 stroke:blue,color:green,font-weight:bold,stroke-dasharray:4 2\n  linkStyle 9 stroke:red\n  linkStyle default fill:none';
    const l = layout(parse(src), pixelRuler());
    expect(l.styles?.edges).toEqual({ 1: { stroke: '#f00', strokeWidth: 3 }, 2: { stroke: 'blue', color: 'green', bold: true, dash: '4 2' } });
    expect(l.edges[1]).toMatchObject({ from: 'B', to: 'C' });
    expect(l.styles?.notes).toEqual([{ line: 6, text: 'no link 9 to style' }]);
    const svg = svgOf(src);
    expect(svg).toMatch(/<path class="ursula-edge ursula-edge--normal" style="stroke:#f00;stroke-width:3" data-style="normal" data-from="B" data-to="C" d="[^"]*" marker-end="url\(#ursula-arrow-c0\)"/);
    // The arrowhead of a styled line is a marker of its own in the colour of the line.
    expect(svg).toContain('<marker id="ursula-arrow-c0"');
    expect(svg).toMatch(/<marker id="ursula-arrow-c1"[^>]*><path class="ursula-arrow" style="fill:blue"/);
    expect(svg).toMatch(/<text class="ursula-edge-label" style="fill:green;fill-opacity:1;font-weight:700"/);
  });

  it('says that a line has no face to fill', () => {
    const l = layout(parse('flowchart LR\n  A --> B\n  linkStyle 0 fill:#f00,stroke:#0f0'), pixelRuler());
    expect(l.styles).toEqual({ nodes: {}, edges: { 0: { stroke: '#0f0' } }, notes: [{ line: 3, text: "'fill' is not applied to a line" }] });
  });

  it('styles a line by its id, and a subgraph', () => {
    const src = 'flowchart LR\n  subgraph one [One]\n    A e1@--> B\n  end\n  B --> C\n  classDef hot stroke:#d33\n  class e1 hot\n  style one fill:#102040,stroke:#f00';
    const svg = svgOf(src);
    expect(svg).toMatch(/style="stroke:#d33" data-style="normal" data-from="A" data-to="B" d="[^"]*" marker-end="url\(#ursula-arrow-c0\)"/);
    expect(svg).toMatch(/<rect class="ursula-lane[^"]*" style="fill:#102040;stroke:#f00"/);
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
    expect(parts.find((e) => e.cls === 'ursula-cell-body')?.style).toBe('fill:#fff;fill-opacity:1;font-weight:700');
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
    expect(svg).toMatch(/<rect class="ursula-box[^"]*" style="fill:#6e6ce6;stroke:#333;stroke-width:4"[^>]*data-block="A"/);
    expect(svg).toMatch(/<text class="ursula-name[^"]*" style="fill:#000000;fill-opacity:1"[^>]*>A</);
    expect(svg).toMatch(/<rect class="ursula-box[^"]*" style="fill:#bbf;stroke:#f66;stroke-width:2;stroke-dasharray:5 5"[^>]*data-block="B"/);
    expect(svg).toMatch(/<text class="ursula-name[^"]*" style="fill:#fff;fill-opacity:1"[^>]*>B</);
  });

  it('gives the marks of a block the colour of its outline, not its fill', () => {
    const svg = svgOf('block\n  A[["Sub"]]\n  style A fill:#102040,stroke:#f66');
    expect(svg).toMatch(/<rect class="ursula-box[^"]*" style="fill:#102040;stroke:#f66"/);
    expect([...svg.matchAll(/<path class="ursula-rule" style="([^"]*)"/g)].map((m) => m[1])).toEqual(['stroke:#f66', 'stroke:#f66']);
  });

  it('colours the tiles under a treemap group that carries a class', () => {
    const src = 'treemap-beta\n"Main"\n    "A": 20\n    "B":::important\n        "B1": 10\n        "B2": 15:::other\n\nclassDef important fill:#f96,stroke:#333,stroke-width:2px;\nclassDef other fill:#102040';
    const tiles = [...svgOf(src).matchAll(/<rect class="ursula-tile[^"]*"(?: style="([^"]*)")?[^>]*data-label="([^"]*)"/g)].map((m) => [m[2], m[1] ?? '']);
    expect(tiles).toEqual([
      ['A', ''],
      ['B1', 'fill:#f96;stroke:#333;stroke-width:2'],
      ['B2', 'fill:#102040;stroke:#333;stroke-width:2'],
    ]);
  });

  it('writes the colour and the outline of a quadrant point on its dot', () => {
    const src = 'quadrantChart\n  A: [0.2, 0.2] color: #ff3300, stroke-color: teal, stroke-width: 3px\n  B:::k: [0.6, 0.6]\n  C:::none: [0.8, 0.2] color: url(#a)\n  classDef k color: #109060, stroke-width: 2em';
    const svg = svgOf(src);
    expect(svg).toMatch(/<circle class="ursula-series-\d--dot" style="fill:#ff3300;stroke:teal;stroke-width:3"/);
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
  return new RegExp(`color:\\s*${value.replace(/[#()]/g, '\\$&')}\\b`).test(src);
}
