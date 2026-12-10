// A remark plugin: every `mermaid` code block becomes an SVG element tree while the site builds, so it works where
// Markdown becomes HTML (Astro) and where it becomes JSX (MDX in Docusaurus and Next.js).
//
//   import remarkUrsula from 'ursula-diagram/remark';
//   unified().use(remarkParse).use(remarkUrsula).use(remarkRehype).use(rehypeStringify)
import { DEFAULT_CLASS, drawBlock, isDrawn } from './plugins/draw.ts';
import type { DocsPluginOptions } from './plugins/draw.ts';
import { scopeNames } from './plugins/scope.ts';
import type { SvgElement } from './plugins/svg-tree.ts';

export type { DocsPluginOptions } from './plugins/draw.ts';

interface Point {
  line: number;
  column: number;
  offset?: number | undefined;
}

/** The part of a Markdown tree node (mdast) the plugin reads. */
interface Node {
  type: string;
  lang?: string | null | undefined;
  value?: string | undefined;
  position?: { start: Point; end: Point } | undefined;
  children?: Node[] | undefined;
  data?: object | undefined;
}

/** The part of the file being processed (vfile) the plugin reads. */
interface File {
  path?: string | undefined;
  cwd?: string | undefined;
}

/** The path of the file as the build names it, relative to the working folder when it is inside it. */
function fileOf(file: File | undefined): string | undefined {
  const path = file?.path;
  if (typeof path !== 'string' || path === '') return undefined;
  const cwd = typeof file?.cwd === 'string' && file.cwd !== '' ? `${file.cwd.replace(/[\\/]$/, '')}/` : undefined;
  return cwd !== undefined && path.startsWith(cwd) ? path.slice(cwd.length) : path;
}

/** The node a drawn block becomes: remark-rehype writes it as a `<div>` of the class that holds the SVG tree. */
function drawing(node: Node, svg: SvgElement, className: string): Node {
  return {
    type: 'ursulaDiagram',
    value: node.value ?? '',
    ...(node.position ? { position: node.position } : {}),
    data: { hName: 'div', hProperties: { className: [className] }, hChildren: [svg] },
  };
}

/**
 * Draws every code block of the language `mermaid` as an SVG inside `<div class="ursula-diagram">`. The drawing is a
 * tree of elements, not a string of HTML, so it passes through MDX. A block that cannot be drawn prints a warning with
 * the file, the line and the error, and stays a code block. Each drawing's style sheet and ids are scoped to it, so
 * several drawings on a page do not affect each other.
 */
export default function remarkUrsula(options: DocsPluginOptions = {}): (tree: Node, file?: File) => Node {
  const className = options.className ?? DEFAULT_CLASS;
  return (tree, file) => {
    // One run is one page: the names of its drawings start anew.
    const scopeOf = scopeNames();
    // A node is copied only when something under it changed; the rest of the tree is shared with the one given.
    const walk = (node: Node): Node => {
      if (node.type === 'code' && isDrawn(node.lang, options)) {
        const svg = drawBlock(node.value ?? '', options, { file: fileOf(file), line: node.position?.start.line }, scopeOf);
        return svg === undefined ? node : drawing(node, svg, className);
      }
      if (!node.children) return node;
      const children = node.children.map(walk);
      return children.some((child, i) => child !== node.children?.[i]) ? { ...node, children } : node;
    };
    return walk(tree);
  };
}
