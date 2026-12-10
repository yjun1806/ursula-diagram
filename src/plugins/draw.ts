// What the docs build plugins share: their options, drawing one block, and what a block that cannot be drawn says.
import '../index.ts';
import { selectFrontEnd } from '../registry.ts';
import type { SvgOptions } from '../render/svg.ts';
import { scopeDrawing } from './scope.ts';
import { svgTree } from './svg-tree.ts';
import type { SvgElement } from './svg-tree.ts';

/** The options of the markdown-it and the remark plugin. */
export interface DocsPluginOptions {
  /** The language of the code blocks to draw. Default `'mermaid'`. */
  lang?: string;
  /** The class of the `<div>` around each drawing. Default `'ursula-diagram'`. */
  className?: string;
  /**
   * What a block that cannot be drawn does. `'warn'` (the default) prints one line and leaves the code block on the
   * page; `'throw'` stops the build with that line.
   */
  onError?: 'warn' | 'throw';
  /** The widest a drawing may be, in pixels; a wider one is laid out again to fit, as `render` does. */
  maxWidth?: number;
  /** New captions for the legend of a drawing, or `false` for no legend, as `render` takes it. */
  legend?: SvgOptions['legend'];
}

export const DEFAULT_LANG = 'mermaid';
export const DEFAULT_CLASS = 'ursula-diagram';

/** True when the info string of a code block (`mermaid`, `mermaid title="x"`) names the language to draw. */
export function isDrawn(info: string | null | undefined, options: DocsPluginOptions): boolean {
  return (info ?? '').trim().split(/\s+/)[0] === (options.lang ?? DEFAULT_LANG);
}

/** Where a block is: the file when the build names one, and the line of the block in it. */
export interface BlockPlace {
  file?: string | undefined;
  line?: number | undefined;
}

function failure(error: unknown, place: BlockPlace): string {
  const message = (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '';
  const where = [place.file, place.line].filter((part) => part !== undefined && part !== '').join(':');
  return `ursula-diagram: ${where === '' ? '' : `${where}: `}${message}`;
}

/**
 * The drawing of one block as a tree of elements, or undefined when it cannot be drawn and `onError` is `'warn'`: the
 * warning is printed and the caller leaves the code block as it is. `scopeOf` names the drawing on its page
 * (`scopeNames`), so that its style sheet and its ids stay its own beside the other drawings of the page.
 */
export function drawBlock(source: string, options: DocsPluginOptions, place: BlockPlace, scopeOf: (svg: string) => string): SvgElement | undefined {
  try {
    const svg = selectFrontEnd(source).svg(source, {
      ...(options.maxWidth === undefined ? {} : { maxWidth: options.maxWidth }),
      ...(options.legend === undefined ? {} : { legend: options.legend }),
    });
    return scopeDrawing(svgTree(svg), scopeOf(svg));
  } catch (error) {
    const line = failure(error, place);
    if (options.onError === 'throw') throw new Error(line, { cause: error });
    console.warn(line);
    return undefined;
  }
}
