import { cellRuler, pixelRuler } from '../metrics.ts';
import { registerFrontEnd } from '../registry.ts';
import type { FrontEnd } from '../registry.ts';
import { renderThemedScene } from '../render/scene-svg.ts';
import { coloursOf } from '../render/svg.ts';
import { layoutVenn } from './layout.ts';
import { parseVenn } from './parse.ts';
import { vennTextSpans } from './text.ts';
import { joinSpans } from '../text/terminal.ts';

export const vennFrontEnd: FrontEnd = {
  name: 'venn',
  headers: ['venn-beta'],
  svg(src, opts) {
    const layout = layoutVenn(parseVenn(src, opts.heading), pixelRuler(), coloursOf(opts));
    return renderThemedScene(layout.scene, opts.title === undefined ? {} : { title: opts.title });
  },
  textLines(src, maxWidth, opts) {
    return vennTextSpans(parseVenn(src, opts.heading), maxWidth).map(joinSpans);
  },
  textSpans(src, maxWidth, opts) {
    return vennTextSpans(parseVenn(src, opts.heading), maxWidth);
  },
  json(src, mode, opts) {
    const venn = parseVenn(src, opts.heading);
    return { venn, ...layoutVenn(venn, mode === 'text' ? cellRuler() : pixelRuler(), coloursOf(opts)) };
  },
};

registerFrontEnd(vennFrontEnd);
