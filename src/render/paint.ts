import { readColour, readableOn, readsOnBand } from '../style/colour.ts';
import type { Paint } from '../types.ts';
import { escapeXml } from './svg.ts';

/** Classes of the outlines of a node that have a face: they take the fill and the stroke of a paint. */
const FACES: ReadonlySet<string> = new Set(['ursula-node-box', 'ursula-note', 'ursula-zone', 'ursula-lane']);
/** Classes of the strokes of a node without a face of their own: they take the stroke only. */
const STROKES: ReadonlySet<string> = new Set(['ursula-note-fold', 'ursula-actor', 'ursula-edge', 'ursula-end-stroke', 'ursula-end-cross']);
/** Marks at the end of a line: a hollow one takes the stroke, a solid one is filled with it too. */
const HOLLOW = 'ursula-end-hollow';
const SOLID: ReadonlySet<string> = new Set(['ursula-arrow', 'ursula-end-solid', 'ursula-end-dot']);
/** The patch behind the name of a cluster that a line passes: it takes the fill of the cluster. */
const KNOCKOUT = 'ursula-zone-knock';
/** Classes of the texts of a node, a cluster, a lane and a label. */
const TEXTS: ReadonlySet<string> = new Set(['ursula-node-title', 'ursula-node-line', 'ursula-cell-title', 'ursula-cell-tag', 'ursula-cell-body', 'ursula-actor-name', 'ursula-zone-name', 'ursula-lane-label', 'ursula-edge-label']);

const join = (rules: Array<string | undefined>): string => rules.filter((r) => r !== undefined).join(';');

/** The stroke of a paint as CSS declarations. */
function strokeCss(paint: Paint): Array<string | undefined> {
  return [
    paint.stroke === undefined ? undefined : `stroke:${paint.stroke}`,
    paint.strokeWidth === undefined ? undefined : `stroke-width:${paint.strokeWidth}`,
    paint.dash === undefined ? undefined : `stroke-dasharray:${paint.dash}`,
  ];
}

/**
 * The colour of a text on the fill of `paint` when the source gives none: the one that reads on that fill (see
 * `readableOn`). Undefined when the paint has no fill, or when the colours of the drawing read on it as they are.
 */
export function textOn(paint: Paint): string | undefined {
  if (paint.color !== undefined) return paint.color;
  const fill = paint.fill === undefined || paint.fill === 'none' ? undefined : readColour(paint.fill);
  return fill === undefined ? undefined : readableOn(fill);
}

/** The colour of the source for a text on a band of the box: the band is not the fill, so the colour is taken only where it reads on the band. */
function onBand(paint: Paint): string | undefined {
  const colour = paint.color === undefined ? undefined : readColour(paint.color);
  return colour !== undefined && readsOnBand(colour) ? paint.color : undefined;
}

/** A text in the colour and the weight of a paint; `onFill` is false for a text that stands on a band of the box, not on its fill. */
function textCss(paint: Paint, onFill: boolean): string {
  const colour = onFill ? textOn(paint) : onBand(paint);
  return join([colour === undefined ? undefined : `fill:${colour};fill-opacity:1`, paint.bold === undefined ? undefined : `font-weight:${paint.bold ? 700 : 400}`]);
}

/** The paint of a text that stands on the face `paint` colours: its colour reads on the fill, its weight is the one asked for. */
export function textPaint(paint: Paint): Paint {
  const color = textOn(paint);
  return { ...(color === undefined ? {} : { color }), ...(paint.bold === undefined ? {} : { bold: paint.bold }) };
}

/** A face in a paint, as the inline style of the element: the fill and the stroke. */
export function faceStyle(paint: Paint | undefined): string {
  return attr(paint === undefined ? '' : join([paint.fill === undefined ? undefined : `fill:${paint.fill}`, ...strokeCss(paint)]));
}

/** A line in a paint, as the inline style of the element: the stroke only. */
export function lineStyle(paint: Paint | undefined): string {
  return attr(paint === undefined ? '' : join(strokeCss(paint)));
}

/** A text in a paint, as the inline style of the element: its colour, when the paint gives one, and its weight. */
export function textStyle(paint: Paint | undefined): string {
  return attr(paint === undefined ? '' : join([paint.color === undefined ? undefined : `fill:${paint.color};fill-opacity:1`, paint.bold === undefined ? undefined : `font-weight:${paint.bold ? 700 : 400}`]));
}

const attr = (css: string): string => (css === '' ? '' : ` style="${escapeXml(css)}"`);

/** The mark a renderer puts on a text that stands on a band of its box. */
export const ON_BAND = ' data-on="band"';

/**
 * `svg`, the elements of one node, cluster, lane or line, with `paint` written on each as an inline style: the face
 * takes the fill and the stroke, a bare stroke the stroke, a text the colour and the weight. An inline style holds in
 * the light and in the dark scheme alike; what the paint does not name keeps the variables of the drawing.
 */
export function painted(svg: string, paint: Paint | undefined): string {
  if (paint === undefined) return svg;
  return svg.replace(/<(?:rect|ellipse|polygon|path|circle|line|text)( data-on="band")? class="([^"]*)"/g, (tag: string, band: string | undefined, classes: string) => {
    const base = classes.split(' ')[0] ?? '';
    const css = FACES.has(base)
      ? join([paint.fill === undefined ? undefined : `fill:${paint.fill}`, ...strokeCss(paint)])
      : STROKES.has(base) || base === HOLLOW
        ? join(strokeCss(paint))
        : base === KNOCKOUT
          ? join([paint.fill === undefined ? undefined : `fill:${paint.fill}`])
          : SOLID.has(base)
            ? join([paint.stroke === undefined ? undefined : `fill:${paint.stroke}`, base === 'ursula-end-solid' && paint.stroke !== undefined ? `stroke:${paint.stroke}` : undefined])
            : TEXTS.has(base)
              ? textCss(paint, band === undefined)
              : '';
    return css === '' ? tag : `${tag} style="${escapeXml(css)}"`;
  });
}

/** A paint for the marks at the ends of a line: they follow its colour, not its width or its dashes. */
export function markPaint(paint: Paint | undefined): Paint | undefined {
  return paint?.stroke === undefined || paint.stroke === 'none' ? undefined : { stroke: paint.stroke };
}
