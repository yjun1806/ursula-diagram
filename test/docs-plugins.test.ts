// The docs build plugins: `ursula-diagram/markdown-it` and `ursula-diagram/remark`, and the reader that turns the
// engine's SVG into the element tree the remark plugin hands on.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MarkdownIt from 'markdown-it';
import { compile, evaluate } from '@mdx-js/mdx';
import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { render } from '../src/index.ts';
import { COLORS } from '../src/render/colors.ts';
import markdownItUrsula from '../src/markdown-it.ts';
import type { DocsPluginOptions } from '../src/markdown-it.ts';
import { scopeDrawing, scopeNames, scopeSheet } from '../src/plugins/scope.ts';
import { svgText, svgTree } from '../src/plugins/svg-tree.ts';
import type { SvgElement, SvgText } from '../src/plugins/svg-tree.ts';
import remarkUrsula from '../src/remark.ts';

const GOOD = 'flowchart LR\n  A[Start <b>] --> B{Ok & "fine"?}\n  B -->|yes| C[Done]';
const BAD = 'flowchart LR\n  A --> ';
// The good block opens on line 5 and the broken one on line 15.
const PAGE = ['# Page', '', 'Before.', '', '```mermaid', GOOD, '```', '', '```js', 'const a = 1;', '```', '', '```mermaid', BAD, '```', '', 'After.', ''].join('\n');
const WARNING = "line 2: expected a node id near ''";

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The tree written back as the engine writes SVG: attributes in order, text and values escaped, the style sheet as it is. */
function serialise(node: SvgElement | SvgText, raw = false): string {
  if (node.type === 'text') return raw ? node.value : escape(node.value);
  const attributes = Object.entries(node.properties).map(([name, value]) => ` ${name}="${escape(value)}"`).join('');
  if (node.children.length === 0) return `<${node.tagName}${attributes}/>`;
  return `<${node.tagName}${attributes}>${node.children.map((child) => serialise(child, node.tagName === 'style')).join('')}</${node.tagName}>`;
}

/** The two things the engine writes in two ways made one: an empty element (`<text></text>`, `<text/>`) and an apostrophe (`&#39;`, `'`). */
const canonical = (svg: string): string => svg.replace(/<([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*><\/\1>/g, '<$1$2/>').replace(/&#39;/g, "'");

function officialExamples(): Array<{ name: string; source: string }> {
  const root = join(import.meta.dirname, '..', 'site', 'examples', 'official');
  return readdirSync(root).flatMap((type) =>
    readdirSync(join(root, type))
      .filter((file) => file.endsWith('.mmd'))
      .map((file) => ({ name: `${type}/${file}`, source: readFileSync(join(root, type, file), 'utf8') })),
  );
}

/** A drawing as a plugin puts it on a page where it is the first of its kind: scoped by the name of its own text. */
const scoped = (svg: string): string => svgText(scopeDrawing(svgTree(svg), scopeNames()(svg)));

const warnings = (): ReturnType<typeof vi.spyOn> => vi.spyOn(console, 'warn').mockImplementation(() => {});
afterEach(() => vi.restoreAllMocks());

describe('svgTree', () => {
  it('reads elements, attributes and text, with entities read into characters', () => {
    const tree = svgTree(render(GOOD));
    expect(tree.tagName).toBe('svg');
    expect(tree.properties.viewBox).toMatch(/^0 0 \d+ \d+$/);
    expect(tree.properties.class).toBe('ursula');
    const texts: string[] = [];
    const names = new Set<string>();
    const walk = (node: SvgElement | SvgText): void => {
      if (node.type === 'text') texts.push(node.value);
      else {
        names.add(node.tagName);
        node.children.forEach(walk);
      }
    };
    walk(tree);
    expect(texts).toContain('Start <b>');
    expect(texts).toContain('Ok & "fine"?');
    expect([...names]).toEqual(expect.arrayContaining(['svg', 'title', 'style', 'defs', 'marker', 'path', 'g', 'rect', 'text']));
    const style = tree.children.find((c): c is SvgElement => c.type === 'element' && c.tagName === 'style');
    expect(style?.children).toHaveLength(1);
    expect((style?.children[0] as SvgText).value).toContain('@media (prefers-color-scheme: dark){');
  });

  it('reads numeric entities and refuses what the engine never writes', () => {
    expect(svgTree('<svg><text>&#65;&#x42;&apos;</text></svg>').children[0]).toEqual({ type: 'element', tagName: 'text', properties: {}, children: [{ type: 'text', value: "AB'" }] });
    expect(() => svgTree('<svg><!-- note --></svg>')).toThrow(/cannot read the tag/);
    expect(() => svgTree("<svg a='1'/>")).toThrow(/cannot read the tag/);
    expect(() => svgTree('<svg><g></svg>')).toThrow(/closes nothing/);
    expect(() => svgTree('<svg><g>')).toThrow(/never closed/);
    expect(() => svgTree('<svg/><svg/>')).toThrow(/one element/);
    expect(() => svgTree('<svg>&nbsp;</svg>')).toThrow(/unknown entity/);
  });

  it('gives back every official example: the tree written out again is the same drawing', () => {
    const examples = officialExamples();
    expect(examples.length).toBeGreaterThan(500);
    let drawn = 0;
    const different: string[] = [];
    for (const { name, source } of examples) {
      let svg: string;
      try {
        svg = render(source);
      } catch {
        continue;
      }
      drawn++;
      if (serialise(svgTree(svg)) !== canonical(svg)) different.push(name);
    }
    expect(different).toEqual([]);
    expect(drawn).toBeGreaterThan(500);
  });
});

describe('ursula-diagram/markdown-it', () => {
  const page = (options?: DocsPluginOptions, env: Record<string, unknown> = {}): string => new MarkdownIt().use(markdownItUrsula, options).render(PAGE, env);

  it('draws the good block, keeps the broken one as code and warns with the file and the line', () => {
    const warn = warnings();
    const html = page(undefined, { relativePath: 'guide/page.md' });
    expect(html).toContain(`<div class="ursula-diagram">${scoped(render(GOOD))}</div>`);
    expect(html.match(/<svg /g)).toHaveLength(1);
    expect(html).toContain('<pre><code class="language-mermaid">flowchart LR\n  A --&gt; \n</code></pre>');
    expect(html).toContain('<pre><code class="language-js">const a = 1;');
    expect(warn.mock.calls).toEqual([[`ursula-diagram: guide/page.md:15: ${WARNING}`]]);
  });

  it('names only the line when the host names no file', () => {
    const warn = warnings();
    page();
    expect(warn.mock.calls).toEqual([[`ursula-diagram: 15: ${WARNING}`]]);
  });

  it("stops the build with onError: 'throw'", () => {
    const warn = warnings();
    expect(() => page({ onError: 'throw' }, { path: 'docs/page.md' })).toThrow(`ursula-diagram: docs/page.md:15: ${WARNING}`);
    expect(warn).not.toHaveBeenCalled();
  });

  it('takes className, lang, maxWidth and legend', () => {
    warnings();
    expect(page({ className: 'diagram wide' })).toContain('<div class="diagram wide"><svg ');
    // Another language: `mermaid` blocks stay code, and no block is drawn or warned about.
    const other = page({ lang: 'diagram' });
    expect(other).not.toContain('<svg');
    expect(other.match(/language-mermaid/g)).toHaveLength(2);
    expect(new MarkdownIt().use(markdownItUrsula, { lang: 'diagram' }).render('```diagram\nflowchart LR\n  A --> B\n```\n')).toContain('<div class="ursula-diagram"><svg ');

    const wide = `flowchart LR\n  ${Array.from({ length: 12 }, (_, i) => `N${i}[Step number ${i}]`).join(' --> ')}`;
    const one = (source: string, options?: DocsPluginOptions): string => new MarkdownIt().use(markdownItUrsula, options).render(`\`\`\`mermaid\n${source}\n\`\`\`\n`);
    expect(one(wide, { maxWidth: 600 })).toContain(scoped(render(wide, { maxWidth: 600 })));
    expect(render(wide, { maxWidth: 600 })).not.toBe(render(wide));

    const dotted = 'flowchart LR\n  A -.-> B\n  B --> C';
    expect(render(dotted, { legend: false })).not.toBe(render(dotted));
    expect(one(dotted, { legend: false })).toContain(scoped(render(dotted, { legend: false })));
  });

  it('gives a page that becomes a Vue component the SVG as v-html, which keeps its <style> and its braces', () => {
    const source = 'flowchart LR\n  A["{{ user }}\'s cart"] --> B';
    const html = new MarkdownIt().use(markdownItUrsula).render(`\`\`\`mermaid\n${source}\n\`\`\`\n`, { sfcBlocks: {} });
    const attribute = /^<div class="ursula-diagram" v-html="([^"]*)"><\/div>\n$/.exec(html)?.[1];
    expect(attribute).toBeDefined();
    const expression = (attribute ?? '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    // The expression is one string literal with no quote that would end the attribute or the literal early.
    expect(expression).not.toContain("'");
    expect(JSON.parse(expression)).toBe(scoped(render(source)));
  });
});

describe('ursula-diagram/remark', () => {
  const pipeline = (options?: DocsPluginOptions) => unified().use(remarkParse).use(remarkUrsula, options).use(remarkRehype).use(rehypeStringify);
  const html = async (options?: DocsPluginOptions, path?: string): Promise<string> => String(await pipeline(options).process({ value: PAGE, ...(path === undefined ? {} : { path }) }));

  it('draws the good block, keeps the broken one as code and warns with the file and the line', async () => {
    const warn = warnings();
    const out = await html(undefined, 'docs/page.md');
    const drawing = /<div class="ursula-diagram">(<svg [\s\S]*?<\/svg>)<\/div>/.exec(out)?.[1];
    expect(drawing).toBeDefined();
    // rehype writes the same elements, attributes and text as the engine did.
    expect(serialise(svgTree((drawing ?? '').replace(/&#x3C;/g, '&lt;')))).toBe(scoped(render(GOOD)));
    expect(out.match(/<svg /g)).toHaveLength(1);
    expect(out).not.toContain('<pre><svg');
    expect(out).toContain('<pre><code class="language-mermaid">flowchart LR\n  A --> \n</code></pre>');
    expect(out).toContain('<pre><code class="language-js">const a = 1;');
    expect(warn.mock.calls).toEqual([[`ursula-diagram: docs/page.md:15: ${WARNING}`]]);
  });

  it("stops the build with onError: 'throw', and takes className, lang, maxWidth and legend", async () => {
    const warn = warnings();
    await expect(html({ onError: 'throw' }, 'docs/page.md')).rejects.toThrow(`ursula-diagram: docs/page.md:15: ${WARNING}`);
    expect(warn).not.toHaveBeenCalled();
    expect(await html({ className: 'diagram' })).toContain('<div class="diagram"><svg ');
    const other = await html({ lang: 'diagram' });
    expect(other).not.toContain('<svg');
    expect(other.match(/language-mermaid/g)).toHaveLength(2);

    const viewBox = async (source: string, options?: DocsPluginOptions): Promise<string | undefined> =>
      /viewBox="([^"]*)"/.exec(String(await pipeline(options).process(`\`\`\`mermaid\n${source}\n\`\`\`\n`)))?.[1];
    const wide = `flowchart LR\n  ${Array.from({ length: 12 }, (_, i) => `N${i}[Step number ${i}]`).join(' --> ')}`;
    expect(await viewBox(wide, { maxWidth: 600 })).toBe(svgTree(render(wide, { maxWidth: 600 })).properties.viewBox);
    expect(await viewBox(wide, { maxWidth: 600 })).not.toBe(await viewBox(wide));
    const dotted = 'flowchart LR\n  A -.-> B\n  B --> C';
    expect(await viewBox(dotted, { legend: false })).toBe(svgTree(render(dotted, { legend: false })).properties.viewBox);
    expect(await viewBox(dotted, { legend: false })).not.toBe(await viewBox(dotted));
  });

  it('leaves the tree it was given as it was', async () => {
    warnings();
    const processor = unified().use(remarkParse).use(remarkUrsula);
    const before = processor.parse(PAGE);
    const snapshot = JSON.stringify(before);
    const after = await processor.run(before);
    expect(JSON.stringify(before)).toBe(snapshot);
    expect(after).not.toBe(before);
    expect((after as unknown as { children: Array<{ type: string }> }).children.map((c) => c.type)).toEqual(['heading', 'paragraph', 'ursulaDiagram', 'code', 'code', 'paragraph']);
  });

  it('passes through MDX: the compiled page holds the SVG as JSX and renders it', async () => {
    const warn = warnings();
    const mdx = `import { Note } from './note.js'\n\n${PAGE}\n<Note>{1 + 1}</Note>\n`;
    const jsx = String(await compile({ value: mdx, path: 'docs/page.mdx' }, { remarkPlugins: [remarkUrsula], jsx: true }));
    expect(jsx).toContain('<_components.div className="ursula-diagram"><_components.svg');
    expect(jsx).toContain('viewBox="0 0 ');
    expect(jsx).toContain('textAnchor="middle"');
    expect(jsx).toContain('{"Start <b>"}');
    expect(jsx).toContain('className="language-mermaid"');
    expect(warn.mock.calls).toEqual([[`ursula-diagram: docs/page.mdx:17: ${WARNING}`]]);

    // Run the compiled page with a runtime that writes elements as text, as a JSX runtime would create them.
    type Props = { children?: unknown } & Record<string, unknown>;
    const text = (value: unknown): string => (Array.isArray(value) ? value.map(text).join('') : value === undefined || value === null ? '' : String(value));
    const element = (type: unknown, props: Props): string => {
      if (typeof type === 'function') return text((type as (p: Props) => unknown)(props));
      const names = Object.keys(props).filter((k) => k !== 'children');
      return `<${String(type)}${names.length ? ` ${names.join(' ')}` : ''}>${text(props.children)}</${String(type)}>`;
    };
    const Fragment = (props: Props): string => text(props.children);
    const page = await evaluate(`${GOOD.includes('`') ? '' : `\`\`\`mermaid\n${GOOD}\n\`\`\`\n`}`, { remarkPlugins: [remarkUrsula], jsx: element, jsxs: element, Fragment });
    const out = text((page.default as (p: Props) => unknown)({}));
    expect(out).toMatch(/^<div className><svg xmlns className data-theme viewBox width height role><title>/);
    expect(out).toMatch(/<style>\.ursula:where\(\.u[0-9a-z]{7}\)\{/);
    expect(out).toContain('<text className x y textAnchor dominantBaseline>Start <b></text>');
    expect(out.match(/<g /g)?.length).toBe(render(GOOD).match(/<g /g)?.length);
  });
});

describe('several drawings on one page', () => {
  const example = (name: string): string => readFileSync(join(import.meta.dirname, '..', 'site', 'examples', 'official', name), 'utf8');
  const fence = (source: string): string => `\`\`\`mermaid\n${source.trimEnd()}\n\`\`\`\n`;
  const CLASSES = 'classDiagram\n  class Animal {\n    +String name\n    +eat()\n  }\n  class Dog\n  Animal <|-- Dog';
  const CLASSES_TOO = 'classDiagram\n  class Animal {\n    +String name\n    +int age\n    +eat()\n    +sleep()\n  }';
  const STYLED = 'flowchart LR\n  A --> B\n  B --> C\n  C -.-> A\n  linkStyle 0 stroke:#f00,stroke-width:3px\n  linkStyle 1 stroke:#00f\n  classDef hot fill:#fdd,stroke:#c00\n  class A hot';
  const THEMED = "%%{init: {'themeVariables': {'primaryColor': '#fde', 'lineColor': '#369', 'primaryTextColor': '#123'}}}%%\nflowchart LR\n  A --> B";
  // A C4 drawing and then a block drawing give `.ursula-rule` two colours; two class drawings give one clip path id two rectangles.
  const PAGE_OF_MANY = ['# Many', '', fence(example('c4/01-c4-diagrams.mmd')), fence(example('block/10-example-subroutine-shape.mmd')), fence(CLASSES), fence(CLASSES_TOO), fence(STYLED), fence(GOOD), fence(GOOD), ''].join('\n');

  const viaMarkdownIt = (page: string, env: Record<string, unknown> = {}): string => new MarkdownIt().use(markdownItUrsula, { onError: 'throw' }).render(page, env);
  const viaRemark = async (page: string): Promise<string> =>
    String(await unified().use(remarkParse).use(remarkUrsula, { onError: 'throw' }).use(remarkRehype).use(rehypeStringify).process(page));
  /** The drawings of a built page, each read back into a tree. */
  const drawingsOf = (html: string): SvgElement[] => [...html.matchAll(/<svg [\s\S]*?<\/svg>/g)].map((m) => svgTree(m[0].replace(/&#x3C;/g, '&lt;')));

  interface Facts {
    scope: string;
    ids: string[];
    /** Every id a `url(#id)`, an `href="#id"` or an `aria-` id list names, in the attributes and in the style sheet. */
    references: string[];
    selectors: string[];
    sheet: string;
  }

  /** What one drawing on a page defines and points at. Its sheet holds no brace inside a string, so the rules are read plainly here. */
  function facts(tree: SvgElement): Facts {
    const ids: string[] = [];
    const references: string[] = [];
    let sheet = '';
    const urls = (text: string): string[] => [...text.matchAll(/url\(\s*["']?#([^"')\s]+)/g)].map((m) => m[1] ?? '');
    const walk = (node: SvgElement | SvgText, parent?: SvgElement): void => {
      if (node.type === 'text') {
        if (parent?.tagName === 'style') sheet += node.value;
        return;
      }
      for (const [name, value] of Object.entries(node.properties)) {
        if (name === 'id') ids.push(value);
        else if (name === 'href' || name === 'xlink:href') references.push(...(value.startsWith('#') ? [value.slice(1)] : []));
        else if (name.startsWith('aria-') && /(?:by|controls|owns|details|flowto|activedescendant|errormessage)$/.test(name)) references.push(...value.split(/\s+/));
        else references.push(...urls(value));
      }
      node.children.forEach((child) => walk(child, node));
    };
    walk(tree);
    references.push(...urls(sheet));
    const rules = sheet.replace(/@media[^{]*\{/g, '');
    const selectors = [...rules.matchAll(/([^{}]+)\{[^}]*\}/g)].flatMap((m) => (m[1] ?? '').split(',').map((selector) => selector.trim()));
    return { scope: (tree.properties.class ?? '').split(' ')[1] ?? '', ids, references, selectors, sheet };
  }

  /** Fails unless every drawing of the page keeps its rules, its ids and its references to itself. */
  function expectApart(drawings: SvgElement[]): Facts[] {
    const all = drawings.map(facts);
    for (const [i, one] of all.entries()) {
      expect(one.scope, `drawing ${i} has no scope`).toMatch(/^u[0-9a-z]{7}(?:-\d+)?$/);
      expect(drawings[i]?.properties.class).toBe(`ursula ${one.scope}`);
      expect(one.selectors.length, `drawing ${i} has no rules`).toBeGreaterThan(1);
      // A selector either starts at this drawing's root or below it; `(` ends the scope name, so no other name fits.
      const outside = one.selectors.filter((selector) => !selector.startsWith(`.ursula:where(.${one.scope})`) && !selector.startsWith(`:where(.${one.scope}) `));
      expect(outside, `drawing ${i}: selectors that reach outside it`).toEqual([]);
      expect(one.ids.filter((id) => !id.endsWith(`-${one.scope}`)), `drawing ${i}: ids without its scope`).toEqual([]);
      expect(one.references.filter((id) => !one.ids.includes(id)), `drawing ${i}: references to ids outside it`).toEqual([]);
    }
    const scopes = all.map((one) => one.scope);
    expect(new Set(scopes).size, `scopes repeat: ${scopes.join(' ')}`).toBe(scopes.length);
    const ids = all.flatMap((one) => one.ids);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i), 'ids that occur twice on the page').toEqual([]);
    return all;
  }

  /** The scoped drawing with the scope taken out again, as text. */
  const unscoped = (tree: SvgElement, scope: string): string =>
    serialise(tree).replaceAll(`:where(.${scope}) `, '').replaceAll(`:where(.${scope})`, '').replaceAll(`-${scope}`, '').replace(`class="ursula ${scope}"`, 'class="ursula"');

  it('keeps the rules, the ids and the references of each drawing to itself, through both plugins', async () => {
    for (const html of [viaMarkdownIt(PAGE_OF_MANY), viaMarkdownIt(PAGE_OF_MANY, { sfcBlocks: {} }).replace(/v-html="([^"]*)"><\/div>/g, (_, v: string) => `>${JSON.parse(v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) as string}</div>`), await viaRemark(PAGE_OF_MANY)]) {
      const drawings = drawingsOf(html);
      expect(drawings).toHaveLength(7);
      const all = expectApart(drawings);
      // What collided before: the two colours of `.ursula-rule`, the markers every drawing names alike, one clip path id.
      const rule = (one: Facts | undefined): string | undefined => new RegExp(`:where\\(\\.${one?.scope}\\) \\.ursula-rule\\{([^}]*)\\}`).exec(one?.sheet ?? '')?.[1];
      expect(rule(all[0])).toContain('--ursula-hair');
      expect(rule(all[1])).toContain('--ursula-surface');
      expect(all.filter((one) => one.ids.includes(`ursula-arrow-${one.scope}`)).length).toBeGreaterThan(3);
      const [first, second] = [all[2], all[3]].map((one) => one?.ids.find((id) => id.startsWith('ursula-band-Animal-')));
      expect(first).toBeDefined();
      expect(second).toBeDefined();
      expect(first).not.toBe(second);
      // The same drawing twice on the page: the second one is counted.
      expect(all[6]?.scope).toBe(`${all[5]?.scope}-2`);
      // A styled line has a marker of its own colour, and the line points at that one.
      expect(all[4]?.references.filter((id) => id !== `ursula-arrow-${all[4]?.scope}`).length).toBeGreaterThan(0);
    }
  });

  it('gives the same page twice the same HTML, and a drawing the same name wherever it stands', async () => {
    expect(viaMarkdownIt(PAGE_OF_MANY)).toBe(viaMarkdownIt(PAGE_OF_MANY));
    expect(await viaRemark(PAGE_OF_MANY)).toBe(await viaRemark(PAGE_OF_MANY));
    // One plugin on two pages in a row: the count of a page does not run on into the next.
    const md = new MarkdownIt().use(markdownItUrsula);
    expect(md.render(fence(GOOD))).toBe(md.render(fence(GOOD)));
    const processor = unified().use(remarkParse).use(remarkUrsula).use(remarkRehype).use(rehypeStringify);
    expect(String(await processor.process(fence(GOOD)))).toBe(String(await processor.process(fence(GOOD))));
    // Both plugins give a drawing the same name, and a drawing added above it does not change it.
    const alone = facts(drawingsOf(viaMarkdownIt(fence(GOOD)))[0] as SvgElement).scope;
    expect(facts(drawingsOf(await viaRemark(fence(GOOD)))[0] as SvgElement).scope).toBe(alone);
    expect(facts(drawingsOf(viaMarkdownIt(fence(CLASSES) + fence(GOOD)))[1] as SvgElement).scope).toBe(alone);
  });

  it('changes nothing else: a drawing alone still reads the variables of the site, with rules of the weight they had', () => {
    const svg = render(GOOD);
    const [tree] = drawingsOf(viaMarkdownIt(fence(GOOD)));
    const one = facts(tree as SvgElement);
    // Taking the scope out gives the engine's drawing back, so the declarations and every other attribute are its own.
    expect(unscoped(tree as SvgElement, one.scope)).toBe(canonical(svg));
    // The colours still come from `--ursula-*` variables, which the drawing never sets: a value the site gives on
    // `.ursula-diagram` or above reaches every element. `:where()` adds nothing to a selector's specificity.
    expect(one.sheet.match(/var\(--ursula-/g)?.length).toBe(svg.match(/var\(--ursula-/g)?.length);
    expect(one.sheet).not.toMatch(/[{;]\s*--ursula-/);
    expect(one.sheet).toContain(`.ursula:where(.${one.scope}){background:var(--ursula-bg,transparent)`);
    expect(one.sheet).toContain(`@media (prefers-color-scheme: dark){\n.ursula:where(.${one.scope}){`);
    expect(viaMarkdownIt(fence(GOOD))).toMatch(/^<div class="ursula-diagram"><svg xmlns="http:\/\/www.w3.org\/2000\/svg" class="ursula u[0-9a-z]{7}" /);
  });

  it('scopes every official example, with both presets and with styles, and only adds the scope', () => {
    const sources = [...officialExamples(), { name: 'styled lines', source: STYLED }, { name: 'theme variables', source: THEMED }, { name: 'two classes', source: CLASSES }];
    expect(sources.length).toBeGreaterThan(530);
    const failed: string[] = [];
    let drawn = 0;
    let withIds = 0;
    for (const { name, source } of sources) {
      for (const preset of [undefined, 'monochrome', 'blueprint'] as const) {
        let svg: string;
        try {
          svg = render(source, preset === undefined ? {} : { preset });
        } catch {
          continue;
        }
        drawn++;
        try {
          const tree = scopeDrawing(svgTree(svg), 'u0000000');
          const [one] = expectApart([tree]);
          if ((one?.ids.length ?? 0) > 0) withIds++;
          if (unscoped(tree, 'u0000000') !== canonical(svg)) failed.push(`${name} (${preset ?? 'no preset'}): more than the scope changed`);
        } catch (error) {
          failed.push(`${name} (${preset ?? 'no preset'}): ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
        }
      }
    }
    expect(failed).toEqual([]);
    expect(drawn).toBeGreaterThan(1590);
    expect(withIds).toBeGreaterThan(300);
  });

  it('refuses a style sheet or a reference it cannot scope', () => {
    const root = svgTree('<svg class="ursula" data-theme="band"><g id="a"/></svg>');
    const sheet = (css: string): string => scopeSheet(css, 's', root, (id) => `${id}-s`);
    expect(sheet(".ursula{font-family:'a}b', \"c{d\"}\n.x > .y,[data-role=\"start\"] .z{fill:url(#a)}\n@media (prefers-color-scheme: dark){\n.ursula .x{fill:red}\n}")).toBe(
      ".ursula:where(.s){font-family:'a}b', \"c{d\"}\n:where(.s) .x > .y,:where(.s) [data-role=\"start\"] .z{fill:url(#a-s)}\n@media (prefers-color-scheme: dark){\n.ursula:where(.s) .x{fill:red}\n}",
    );
    expect(() => sheet('@keyframes spin{from{opacity:0}to{opacity:1}}')).toThrow(/at-rule @keyframes spin/);
    expect(() => sheet("@import url('x.css');")).toThrow(/cannot read the style sheet/);
    expect(() => sheet('@font-face{font-family:x}')).toThrow(/at-rule @font-face/);
    expect(() => sheet('/* note */.x{fill:red}')).toThrow(/cannot read the style sheet/);
    expect(() => sheet('.x{fill:red;.y{fill:blue}}')).toThrow(/cannot read the style sheet/);
    expect(() => sheet('.x{fill:red')).toThrow(/never ends/);
    expect(() => sheet('.x{fill:red}}')).toThrow(/stray \}/);
    expect(() => sheet("@media print{.x{fill:red}")).toThrow(/never ends/);
    expect(() => sheet(".x{font-family:'a\\'b'}")).toThrow(/escape|never ends|cannot read/);
    for (const selector of ['svg .x', '#a', '.x:hover', '.x::before', '*', ':root', '.x:not(.y)', '.x >', '']) expect(() => sheet(`${selector}{fill:red}`), selector).toThrow(/cannot read the s/);
    // `[data-theme]` is on the root, so the selector may mean the root or something inside it.
    expect(() => sheet('[data-theme="band"] .x{fill:red}')).toThrow(/may mean the root/);
    expect(sheet('.ursula[data-theme="band"] .x{fill:red}')).toBe('.ursula[data-theme="band"]:where(.s) .x{fill:red}');

    expect(() => scopeDrawing(svgTree('<svg class="ursula"><path marker-end="url(#gone)"/></svg>'), 's')).toThrow(/#gone is not an id/);
    expect(() => scopeDrawing(svgTree('<svg class="ursula"><use href="#gone"/></svg>'), 's')).toThrow(/#gone is not an id/);
    expect(() => scopeDrawing(svgTree('<svg class="ursula"><g id="a"/><g data-target="#a"/></svg>'), 's')).toThrow(/names an id in a way/);
    const given = svgTree('<svg class="ursula" aria-labelledby="t d"><title id="t">T</title><desc id="d">D</desc><style>.ursula-x{fill:url(#p)}</style><pattern id="p"/><use xlink:href="#p" style="mask:url(#p)" fill="url(\'#p\')"/><a href="https://example.com/#p"/></svg>');
    const before = JSON.stringify(given);
    expect(serialise(scopeDrawing(given, 's'))).toBe(
      '<svg class="ursula s" aria-labelledby="t-s d-s"><title id="t-s">T</title><desc id="d-s">D</desc><style>:where(.s) .ursula-x{fill:url(#p-s)}</style><pattern id="p-s"/><use xlink:href="#p-s" style="mask:url(#p-s)" fill="url(\'#p-s\')"/><a href="https://example.com/#p"/></svg>',
    );
    expect(JSON.stringify(given)).toBe(before);
    // A name comes from the text alone; the same text again on one page is counted.
    const [first, other, second, third] = ((names) => ['a', 'b', 'a', 'a'].map(names))(scopeNames());
    expect(first).toMatch(/^u[0-9a-z]{7}$/);
    expect(other).toMatch(/^u[0-9a-z]{7}$/);
    expect(other).not.toBe(first);
    expect([second, third]).toEqual([`${first}-2`, `${first}-3`]);
    expect(scopeNames()('a')).toBe(first);
  });
});

describe('the Docs build plugins pages', () => {
  const pages = ['site/guide/docs-plugins.md', 'site/ko/guide/docs-plugins.md'].map((page) => ({ page, text: readFileSync(join(import.meta.dirname, '..', page), 'utf8') }));
  const fences = (text: string): string[] => [...text.matchAll(/^```[^\n]*\n[\s\S]*?^```$/gm)].map((m) => m[0]);

  it('hold the same code in English and Korean', () => {
    expect(fences(pages[1]?.text ?? '')).toEqual(fences(pages[0]?.text ?? ''));
    expect(fences(pages[0]?.text ?? '').length).toBeGreaterThan(8);
  });

  it('name every option and show the warning a broken block prints', () => {
    const options: Array<keyof DocsPluginOptions> = ['lang', 'className', 'onError', 'maxWidth', 'legend'];
    const warn = warnings();
    new MarkdownIt().use(markdownItUrsula).render(PAGE, { relativePath: 'guide/page.md' });
    const line = String(warn.mock.calls[0]?.[0]);
    for (const { page, text } of pages) {
      for (const option of options) expect(text, `${page} lacks the option ${option}`).toContain(`| \`${option}\` |`);
      expect(text, `${page} shows another warning than the plugin prints`).toContain(`\`\`\`text\n${line}\n\`\`\``);
    }
  });

  it('give the light and the dark value of every colour that has two', () => {
    const names = Object.keys(COLORS).filter((name) => COLORS[name]?.[0] !== COLORS[name]?.[1]);
    expect(names.length).toBeGreaterThan(30);
    const block = (selector: string, value: 0 | 1): string => `${selector} {\n${names.map((name) => `  --ursula-${name}: ${COLORS[name]?.[value]};`).join('\n')}\n}`;
    for (const { page, text } of pages) {
      expect(text, `${page}: the light values differ from the engine's`).toContain(block('.ursula-diagram', 0));
      expect(text, `${page}: the dark values differ from the engine's`).toContain(block('.dark .ursula-diagram', 1));
    }
  });

  it('draw the block they show as a drawing', () => {
    for (const { text } of pages) {
      const [source, drawn] = [/^```mermaid\n([\s\S]*?)^```$/m.exec(text)?.[1], /^```drawing\n([\s\S]*?)^```$/m.exec(text)?.[1]];
      expect(drawn).toBe(source);
      expect(render(drawn ?? '')).toMatch(/^<svg /);
    }
  });
});
