import { describe, expect, it } from 'vitest';
import { renderHtml } from '../src/html.ts';
import { layout, parse, pixelRuler, renderSvg, selectFrontEnd } from '../src/index.ts';
import { BAKE_SOURCE, decodeSource, encodeSource, fileBase, SAVE_SOURCE } from '../src/render/html.ts';
import { PRESETS } from '../src/render/colors.ts';
import { bakeSvg } from '../src/render/png.ts';
import { FONT_STACK } from '../src/render/svg.ts';
import { sceneStyleSheet } from '../src/render/scene-svg.ts';

const SRC = `swimlane-beta LR
  subgraph a[Alpha]
    n1[First<br>line] --> n2[Second]
  end
  subgraph b[Beta]
    n3[Third]
  end
  n2 ==>|go| n3
  n3 -.-> n1
  n1 --> n1`;

/** Attribute values of every tag that carries `name`. */
function values(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((m) => m[1] ?? '');
}

describe('renderHtml', () => {
  const html = renderHtml(SRC, { title: 'Order flow' });

  it('is a complete document with the drawing inline', () => {
    expect(html.startsWith('<!doctype html>\n<html')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('name="viewport"');
    expect(html).toContain('<title>Order flow</title>');
    expect(html).toContain('<svg ');
    for (const label of ['Theme', 'PNG', 'SVG', 'Copy source']) expect(html).toContain(`>${label}</button>`);
  });

  it('refers to nothing outside the file', () => {
    const refs = [...values(html, 'src'), ...values(html, 'href')];
    expect(refs.filter((r) => /^(https?:)?\/\//.test(r))).toEqual([]);
    const withoutNamespace = html.replace(/xmlns="[^"]*"/g, '');
    expect(withoutNamespace).not.toMatch(/https?:\/\//);
    expect(withoutNamespace).not.toMatch(/url\(\s*['"]?(https?:)?\/\//);
  });

  it('is the same bytes for the same input', () => {
    expect(renderHtml(SRC, { title: 'Order flow' })).toBe(html);
  });

  it('marks every node and every edge so that pressing can follow them', () => {
    const g = parse(SRC);
    const l = layout(g, pixelRuler());
    const nodeIds = values(html, 'data-node');
    expect(nodeIds.sort()).toEqual(l.nodes.map((n) => n.id).sort());
    const pairs = [...html.matchAll(/<path class="ursula-edge[^"]*"[^>]*data-from="([^"]*)" data-to="([^"]*)"/g)].map((m) => `${m[1]}>${m[2]}`);
    expect(pairs.sort()).toEqual(l.edges.map((e) => `${e.from}>${e.to}`).sort());
    expect(html.match(/tabindex="0" role="button" data-node=/g)?.length).toBe(l.nodes.length);
    expect(html).toContain('svg[data-focus] [data-node]:not([data-on])');
  });

  it('carries the source and gives it back', () => {
    const tricky = 'flowchart LR\n  A["x </script> y <!-- z \\ w"] --> B';
    const page = renderHtml(tricky);
    const body = /<script type="text\/plain" id="ursula-source">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? '';
    expect(body).not.toContain('</script');
    expect(decodeSource(body)).toBe(tricky);
    expect(decodeSource(encodeSource(SRC))).toBe(SRC);
  });

  it('starts in the light or dark scheme asked for', () => {
    expect(renderHtml(SRC, { theme: 'dark' })).toContain('<html lang="en" data-theme="dark">');
    expect(renderHtml(SRC, { theme: 'light' })).toContain('data-theme="light"');
    expect(renderHtml(SRC)).not.toContain('data-theme="dark">');
    expect(html).toContain('@media (prefers-color-scheme:dark){:root:not([data-theme="light"])');
    expect(html).toContain(':root[data-theme="dark"]{');
    expect(html).toContain('@media print');
  });

  it('escapes the title', () => {
    const page = renderHtml(SRC, { title: '<b>"A" & B</b>' });
    expect(page).toContain('<title>&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;</title>');
    expect(page).not.toContain('<b>"A"');
    expect(page).toContain('<h1>&lt;b&gt;');
  });

  it('names saved files after the title', () => {
    expect(fileBase('Order Flow: v2')).toBe('order-flow-v2');
    expect(fileBase(undefined)).toBe('diagram');
    expect(html).toContain('data-file="order-flow"');
  });

  it('draws sequence diagrams too, without the pressing', () => {
    const page = renderHtml('sequenceDiagram\n  A->>B: hi');
    expect(page).toContain('<svg ');
    expect(page).not.toContain('data-node=');
  });

  it('stays under 100 KB', () => {
    expect(html.length).toBeLessThan(100_000);
  });
});

describe('saving with baked colours', () => {
  const bake = new Function(`return ${BAKE_SOURCE}`)() as (text: string, get: (name: string) => string) => string;

  it('leaves no variable in the SVG it saves', () => {
    const svg = renderSvg(layout(parse(SRC), pixelRuler()));
    expect(svg).toContain('var(--ursula-');
    const baked = bake(svg, (name) => `#${name.length}${name.length}${name.length}`);
    expect(baked).not.toContain('var(');
    expect(baked).toContain('#222');
  });

  it('is the same SVG as the page draws, apart from colours', () => {
    const svg = renderSvg(layout(parse(SRC), pixelRuler()));
    const baked = bake(svg, () => '#000000');
    expect(baked.replace(/#000000/g, '')).toBe(svg.replace(/var\(--ursula-[a-z-]+,[^)]*\)/g, ''));
  });

  it('wraps the drawing in no class a drawing styles', () => {
    const page = renderHtml('sequenceDiagram\n  A->>B: hi\n  loop again\n    B->>A: yo\n  end');
    const outer = page.slice(page.indexOf('<body'), page.indexOf('<svg '));
    const classes = values(outer, 'class').flatMap((v) => v.split(/\s+/));
    expect(classes.length).toBeGreaterThan(0);
    const sheet = sceneStyleSheet();
    for (const name of classes) expect(sheet).not.toMatch(new RegExp(`\\.${name}[^a-z-]`));
  });
});

describe('saving a drawing that sets its own colours', () => {
  const THEMED = "%%{init: {'themeVariables': {'lineColor': '#dd3333', 'primaryColor': '#102040'}}}%%\nflowchart LR\n  A[Start] -->|go| B{Ok?}";
  /** The colour variables a style attribute or a `:root{…}` rule sets, by name. */
  const variables = (css: string): Record<string, string> => Object.fromEntries([...css.matchAll(/--ursula-([a-z0-9-]+):([^;}"]+)/g)].map((m) => [m[1] as string, (m[2] as string).trim()]));
  /**
   * What the page's save code gives for `page`, run against stand-ins for the document: the drawing is an element
   * with its own style attribute inside a root that declares the page's variables, and a computed style is what an
   * element declares over what it inherits, as in a browser.
   */
  const saved = (page: string): string => {
    const save = new Function(`${BAKE_SOURCE}\n${SAVE_SOURCE}\nreturn ursulaSaved;`)() as (svg: object, styleOf: (el: object) => { getPropertyValue(name: string): string; fontFamily: string }, serialize: (el: object) => string) => string;
    const text = /<div class="ursula-viewport">(<svg[\s\S]*<\/svg>)<\/div>/.exec(page)?.[1] ?? '';
    const onPage = variables(/:root\{([^}]*)\}/.exec(page)?.[1] ?? '');
    const element = (markup: string): object => ({
      markup,
      cloneNode() {
        return element(markup);
      },
      setAttribute(this: { markup: string }, name: string, value: string) {
        this.markup = this.markup.replace(new RegExp(`^<svg( ${name}="[^"]*")?`), `<svg ${name}="${value}"`);
      },
      removeAttribute() {},
      querySelectorAll: () => [],
    });
    const styleOf = (el: object) => {
      const own = variables(/^<svg[^>]*? style="([^"]*)"/.exec((el as { markup: string }).markup)?.[1] ?? '');
      return { getPropertyValue: (name: string) => own[name.replace('--ursula-', '')] ?? onPage[name.replace('--ursula-', '')] ?? '', fontFamily: 'sans-serif' };
    };
    return save(element(text), styleOf, (el) => (el as { markup: string }).markup);
  };

  it('keeps the colours of the theme variables in the SVG the button saves', () => {
    const page = renderHtml(THEMED);
    expect(page).toContain('--ursula-line:#dd3333');
    const svg = saved(page);
    expect(svg).not.toContain('var(');
    expect(svg).toMatch(/\.ursula-edge\{[^}]*stroke:#dd3333/);
    expect(svg).toMatch(/\.ursula-node-box\{fill:#102040/);
    // The same colours as the PNG of the command, which bakes the SVG without a browser.
    const drawn = selectFrontEnd(THEMED).svg(THEMED, {});
    const rule = (text: string, cls: string): string | undefined => new RegExp(`\\.${cls}\\{[^}]*\\}`).exec(text)?.[0];
    for (const cls of ['ursula-edge', 'ursula-node-box', 'ursula-node-title', 'ursula-edge-label-bg']) expect(rule(svg, cls), cls).toBe(rule(bakeSvg(drawn, 'light'), cls));
  });

  it('keeps the colours of a preset, and of theme variables over a preset', () => {
    const plain = saved(renderHtml('flowchart LR\n  A[Start] -->|go| B{Ok?}', { preset: 'blueprint' }));
    expect(plain).toMatch(new RegExp(`\\.ursula-edge\\{[^}]*stroke:${PRESETS.blueprint['line']?.[0]}`));
    const themed = saved(renderHtml(THEMED, { preset: 'blueprint' }));
    expect(themed).toMatch(/\.ursula-edge\{[^}]*stroke:#dd3333/);
    expect(themed).toMatch(new RegExp(`\\[data-role="start"\\] \\.ursula-node-box\\{fill:${PRESETS.blueprint['start-fill']?.[0]}`));
  });
});

describe('one font list', () => {
  // Every picture and the page around it name the system font stack; only text set in a fixed width keeps its own list.
  const families = (text: string): string[] =>
    [...text.matchAll(/font(?:-family)?:(?:\d+ \d+px )?([^;}]*)/g)].map((m) => (m[1] ?? '').trim()).filter((f) => f.endsWith('sans-serif'));
  it('is the system font stack in the svg of every type and in the html page', () => {
    for (const src of ['pie\n  "A" : 1\n  "B" : 2', 'gantt\n  section S\n  Task : a1, 2024-01-01, 3d', SRC]) {
      const page = renderHtml(src);
      const found = new Set(families(page));
      expect([...found]).toEqual([FONT_STACK]);
    }
  });
});
