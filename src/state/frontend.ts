import { layout } from '../layout/index.ts';
import { layoutOptionsOf } from '../layout/options.ts';
import { cellRuler, pixelRuler } from '../metrics.ts';
import { registerFrontEnd } from '../registry.ts';
import type { RenderOptions } from '../registry.ts';
import { coloursOf, renderSvg } from '../render/svg.ts';
import { renderTextLayout, renderTextLayoutSpans } from '../render/text.ts';
import type { Layout } from '../types.ts';
import { parseState } from './parse.ts';
import { titledLines, titledSpans } from '../front/title.ts';

type Opts = Pick<RenderOptions, 'maxWidth' | 'legend' | 'composition' | 'quality'>;

function drawn(src: string, ruler: ReturnType<typeof pixelRuler>, opts: Opts): { layout: Layout; title: string | undefined } {
  const { graph, accTitle } = parseState(src);
  const laid = layout(graph, ruler, { ...layoutOptionsOf(opts), legend: false });
  return { layout: laid, title: accTitle };
}

registerFrontEnd({
  name: 'state',
  headers: ['stateDiagram', 'stateDiagram-v2'],
  svg(src, opts) {
    const { layout: laid, title } = drawn(src, pixelRuler(), opts);
    const name = opts.title ?? title ?? opts.heading;
    return renderSvg(laid, { ...coloursOf(opts), ...(opts.node === undefined ? {} : { node: opts.node }), ...(name === undefined ? {} : { title: name }), ...(opts.heading === undefined ? {} : { drawTitle: opts.heading }) });
  },
  textLines(src, maxWidth, opts) {
    return titledLines(renderTextLayout(drawn(src, cellRuler(), { ...opts, ...(maxWidth === undefined ? {} : { maxWidth }) }).layout), opts.heading, maxWidth);
  },
  textSpans(src, maxWidth, opts) {
    return titledSpans(renderTextLayoutSpans(drawn(src, cellRuler(), { ...opts, ...(maxWidth === undefined ? {} : { maxWidth }) }).layout), opts.heading, maxWidth);
  },
  textLayout(src, maxWidth, opts) {
    return drawn(src, cellRuler(), { ...opts, ...(maxWidth === undefined ? {} : { maxWidth }) }).layout;
  },
  json(src, mode, opts) {
    return drawn(src, mode === 'text' ? cellRuler() : pixelRuler(), opts).layout;
  },
});
