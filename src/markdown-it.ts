// A markdown-it plugin: every `mermaid` code block becomes an inline SVG while the site builds.
//
//   import markdownItUrsula from 'ursula-diagram/markdown-it';
//   md.use(markdownItUrsula);
import { DEFAULT_CLASS, drawBlock, isDrawn } from './plugins/draw.ts';
import type { DocsPluginOptions } from './plugins/draw.ts';
import { scopeNames } from './plugins/scope.ts';
import { svgText } from './plugins/svg-tree.ts';

export type { DocsPluginOptions } from './plugins/draw.ts';

/** The part of a markdown-it token the plugin reads and rewrites. */
interface Token {
  type: string;
  tag: string;
  info: string;
  content: string;
  map: [number, number] | null;
}

/** The part of markdown-it the plugin uses. */
interface MarkdownIt {
  core: { ruler: { after(after: string, name: string, rule: (state: { tokens: Token[]; env?: unknown }) => void): void } };
}

const escapeAttribute = (text: string): string => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The file of the page being rendered, where the host says: VitePress and VuePress (`relativePath`, `path`), Eleventy (`page.inputPath`). */
function fileOf(env: unknown): string | undefined {
  if (typeof env !== 'object' || env === null) return undefined;
  const e = env as { relativePath?: unknown; path?: unknown; filePath?: unknown; page?: { inputPath?: unknown } };
  return [e.relativePath, e.path, e.filePath, e.page?.inputPath].find((v): v is string => typeof v === 'string' && v !== '');
}

/** True when the rendered page becomes a Vue component (VitePress, VuePress): their renderer collects the page's blocks in `env.sfcBlocks`. */
const isVue = (env: unknown): boolean => typeof env === 'object' && env !== null && 'sfcBlocks' in env;

/**
 * The HTML of one drawing. A Vue template drops a `<style>` element and reads `{{ }}` in text, so on a page that
 * becomes a Vue component the SVG is given as the `v-html` of its wrapper, which Vue writes out untouched.
 */
function html(svg: string, className: string, vue: boolean): string {
  const cls = escapeAttribute(className);
  if (!vue) return `<div class="${cls}">${svg}</div>\n`;
  const literal = JSON.stringify(svg).replace(/'/g, '\\u0027');
  return `<div class="${cls}" v-html="${escapeAttribute(literal)}"></div>\n`;
}

/**
 * Draws every code block of the language `mermaid` as an inline SVG inside `<div class="ursula-diagram">`. A block that
 * cannot be drawn prints a warning with the file, the line and the error, and stays a code block. Each drawing's style
 * sheet and ids are scoped to it, so several drawings on a page do not affect each other.
 */
export default function markdownItUrsula(md: MarkdownIt, options: DocsPluginOptions = {}): void {
  md.core.ruler.after('block', 'ursula-diagram', (state) => {
    // One run of the rule is one page: the names of its drawings start anew.
    const scopeOf = scopeNames();
    for (const token of state.tokens) {
      if (token.type !== 'fence' || !isDrawn(token.info, options)) continue;
      const file = fileOf(state.env);
      const svg = drawBlock(token.content, options, { file, line: token.map ? token.map[0] + 1 : undefined }, scopeOf);
      if (svg === undefined) continue;
      token.type = 'html_block';
      token.tag = '';
      token.info = '';
      token.content = html(svgText(svg), options.className ?? DEFAULT_CLASS, isVue(state.env));
    }
  });
}
