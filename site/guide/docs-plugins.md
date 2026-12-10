---
description: 'Draw the Mermaid blocks of a docs site as inline SVG at build time: a markdown-it plugin for VitePress, a remark plugin for Docusaurus, Astro and Next.js MDX.'
---

# Docs build plugins

Two plugins draw every ```` ```mermaid ```` block of a docs site as an inline SVG while the site builds:
`ursula-diagram/markdown-it` for a site built with markdown-it (VitePress) and `ursula-diagram/remark` for a site built
with remark (Docusaurus, Astro, Next.js MDX). The build starts no browser and the page loads no script. Both are part
of the `ursula-diagram` package, so there is nothing else to install:

```bash
npm install ursula-diagram
```

A block like this one in a page:

```mermaid
flowchart LR
  Write[Write Markdown] --> Build{Build the site}
  Build -->|drawn| Page[Page with inline SVG]
  Build -->|error| Warn[Warning, block stays code]
```

becomes this drawing in the built page, inside `<div class="ursula-diagram">`. The plugin drew the one below while
this site was built:

```drawing
flowchart LR
  Write[Write Markdown] --> Build{Build the site}
  Build -->|drawn| Page[Page with inline SVG]
  Build -->|error| Warn[Warning, block stays code]
```

A page can hold any number of drawings. The plugin scopes the style sheet and the ids of each drawing to it, so
several drawings on a page do not affect each other.

## VitePress

```js [.vitepress/config.mjs]
import { defineConfig } from 'vitepress';
import markdownItUrsula from 'ursula-diagram/markdown-it';

export default defineConfig({
  markdown: { config: (md) => md.use(markdownItUrsula) },
});
```

Options go after the plugin: `md.use(markdownItUrsula, { maxWidth: 720 })`. A VitePress page becomes a Vue component,
and a Vue template drops the `<style>` element of an SVG; the plugin sees that the page is one and hands the SVG to
`v-html`, so there is nothing to set. Any other markdown-it site takes the plugin the same way, with `md.use`.

## Docusaurus

```js [docusaurus.config.js]
import remarkUrsula from 'ursula-diagram/remark';

export default {
  presets: [['classic', { docs: { remarkPlugins: [remarkUrsula] } }]],
};
```

`blog` and `pages` take the same `remarkPlugins` key. Options go beside the plugin:
`remarkPlugins: [[remarkUrsula, { maxWidth: 720 }]]`. The drawing is a tree of elements, not a string of HTML, so it
works in `.md` and `.mdx` pages alike.

## Astro

Astro runs remark plugins on its unified processor, which is a package of its own:

```bash
npm install @astrojs/markdown-remark
```

```js [astro.config.mjs]
import { unified } from '@astrojs/markdown-remark';
import { defineConfig } from 'astro/config';
import remarkUrsula from 'ursula-diagram/remark';

export default defineConfig({
  markdown: { processor: unified({ remarkPlugins: [remarkUrsula] }) },
});
```

An Astro project that still lists its plugins under `markdown.remarkPlugins` takes `remarkUrsula` in that list. The
plugin runs before the syntax highlighter, so a drawn block is never highlighted as code.

## Next.js

```js [next.config.mjs]
import createMDX from '@next/mdx';

const withMDX = createMDX({
  options: { remarkPlugins: ['ursula-diagram/remark'] },
});

export default withMDX({ pageExtensions: ['js', 'jsx', 'md', 'mdx'] });
```

Turbopack takes a plugin by its name, so the plugin is given as a string; with options it is
`[['ursula-diagram/remark', { maxWidth: 720 }]]`. Any other unified pipeline takes the function:
`unified().use(remarkParse).use(remarkUrsula).use(remarkRehype)`.

## A block that cannot be drawn

The build goes on. The plugin prints one line with the file, the line where the block starts and the first line of the
error, and the page keeps the block as the code block it was:

```text
ursula-diagram: guide/page.md:15: line 2: expected a node id near ''
```

`line 2` is the line inside the block; the command prints the whole message, with its hint, for the same text.
Docusaurus compiles a page once for the server and once for the browser, so it prints the line twice. To stop the
build at such a block, set `onError: 'throw'`.

## Options

Both plugins take the same options.

| Option | Default | What it does |
| --- | --- | --- |
| `lang` | `'mermaid'` | The language of the code blocks to draw. Blocks of any other language are left alone. |
| `className` | `'ursula-diagram'` | The class of the `<div>` around each drawing. |
| `onError` | `'warn'` | `'warn'` prints the line above and keeps the code block; `'throw'` stops the build with that line. |
| `maxWidth` | none | The widest a drawing may be, in pixels. A wider one is laid out again to fit, as with `render`. |
| `legend` | as drawn | `false` for no legend, or new captions by line style, as with `render`. |

This site sets `lang: 'drawing'`, because its `mermaid` blocks show Mermaid text for the reader to copy.

## Size

A drawing has its own width and height. To keep a wide one inside the text column:

```css
.ursula-diagram svg {
  max-width: 100%;
  height: auto;
}
```

## Light and dark

A drawing reads every colour from a `--ursula-*` variable and carries a light and a dark value for each
([Colours](/guide/colours)). Where the page sets no variable, the drawing follows the visitor's system setting
(`prefers-color-scheme`). That is right for a site without a switch of its own, and needs no CSS.

A site with a light and dark switch has to set the variables, or a drawing stays dark on a page switched to light
while the system is dark. Set the light values on the wrapper and the dark values under the selector the switch puts
on the page:

```css
.ursula-diagram {
  --ursula-fg: #201f1e;
  --ursula-muted: #5b5b59;
  --ursula-faint: #878685;
  --ursula-line: #565554;
  --ursula-border: #484846;
  --ursula-hair: #e2e1e0;
  --ursula-surface: #fcfcfa;
  --ursula-lane: #efeeed;
  --ursula-chip-fill: #f1f0ef;
  --ursula-accent: #82641c;
  --ursula-start-fill: #e5c37a;
  --ursula-accent-tint: #f6ecd7;
  --ursula-on-accent: #201f1e;
  --ursula-bar: #c8c7c6;
  --ursula-tint-outer: #f4f3f1;
  --ursula-tint-inner: #f6f5f3;
  --ursula-tint-chip: #ebeae8;
  --ursula-s1: #82641c;
  --ursula-s1-tint: #f1e7d2;
  --ursula-s2: #007883;
  --ursula-s2-tint: #d2eef1;
  --ursula-s3: #98524d;
  --ursula-s3-tint: #fce1de;
  --ursula-s4: #437746;
  --ursula-s4-tint: #dceedc;
  --ursula-s5: #878685;
  --ursula-s5-tint: #efeeed;
  --ursula-s6: #a5a4a3;
  --ursula-s6-tint: #efeeed;
  --ursula-s7: #5b5b59;
  --ursula-s7-tint: #efeeed;
  --ursula-s8: #c8c7c6;
  --ursula-s8-tint: #efeeed;
}
.dark .ursula-diagram {
  --ursula-fg: #efeeec;
  --ursula-muted: #b2b1af;
  --ursula-faint: #757472;
  --ursula-line: #a5a4a2;
  --ursula-border: #bebdbb;
  --ursula-hair: #2c2b2a;
  --ursula-surface: #171614;
  --ursula-lane: #252422;
  --ursula-chip-fill: #252422;
  --ursula-accent: #dab975;
  --ursula-start-fill: #dab975;
  --ursula-accent-tint: #372c15;
  --ursula-on-accent: #171614;
  --ursula-bar: #434241;
  --ursula-tint-outer: #1e1d1b;
  --ursula-tint-inner: #1c1b19;
  --ursula-tint-chip: #262523;
  --ursula-s1: #cdad69;
  --ursula-s1-tint: #3f3112;
  --ursula-s2: #5ec3ce;
  --ursula-s2-tint: #093a3f;
  --ursula-s3: #e79a93;
  --ursula-s3-tint: #492826;
  --ursula-s4: #8bc18c;
  --ursula-s4-tint: #223a23;
  --ursula-s5: #757472;
  --ursula-s5-tint: #252422;
  --ursula-s6: #6a6967;
  --ursula-s6-tint: #252422;
  --ursula-s7: #b2b1af;
  --ursula-s7-tint: #252422;
  --ursula-s8: #434241;
  --ursula-s8-tint: #252422;
}
```

The selector `.dark` above is VitePress's. Other sites:

| Site | Selector of the dark values |
| --- | --- |
| VitePress | `.dark .ursula-diagram` |
| Docusaurus | `[data-theme='dark'] .ursula-diagram` |
| Astro with Starlight | `[data-theme='dark'] .ursula-diagram` |
| Next.js with next-themes | `.dark .ursula-diagram` or `[data-theme='dark'] .ursula-diagram`, by its `attribute` setting |
| A switch of your own | the class or attribute it sets, before `.ursula-diagram` |

To change a colour for the whole site, give its variable another value in both blocks.
