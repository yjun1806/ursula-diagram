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
import { svgTree } from '../src/plugins/svg-tree.ts';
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
    expect(html).toContain(`<div class="ursula-diagram">${render(GOOD)}</div>`);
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
    expect(one(wide, { maxWidth: 600 })).toContain(render(wide, { maxWidth: 600 }));
    expect(render(wide, { maxWidth: 600 })).not.toBe(render(wide));

    const dotted = 'flowchart LR\n  A -.-> B\n  B --> C';
    expect(render(dotted, { legend: false })).not.toBe(render(dotted));
    expect(one(dotted, { legend: false })).toContain(render(dotted, { legend: false }));
  });

  it('gives a page that becomes a Vue component the SVG as v-html, which keeps its <style> and its braces', () => {
    const source = 'flowchart LR\n  A["{{ user }}\'s cart"] --> B';
    const html = new MarkdownIt().use(markdownItUrsula).render(`\`\`\`mermaid\n${source}\n\`\`\`\n`, { sfcBlocks: {} });
    const attribute = /^<div class="ursula-diagram" v-html="([^"]*)"><\/div>\n$/.exec(html)?.[1];
    expect(attribute).toBeDefined();
    const expression = (attribute ?? '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    // The expression is one string literal with no quote that would end the attribute or the literal early.
    expect(expression).not.toContain("'");
    expect(JSON.parse(expression)).toBe(render(source));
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
    expect(serialise(svgTree((drawing ?? '').replace(/&#x3C;/g, '&lt;')))).toBe(canonical(render(GOOD)));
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
    expect(out).toContain('<style>.ursula{');
    expect(out).toContain('<text className x y textAnchor dominantBaseline>Start <b></text>');
    expect(out.match(/<g /g)?.length).toBe(render(GOOD).match(/<g /g)?.length);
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
