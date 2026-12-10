import type { ColorTable } from './colors.ts';
import { contrastOnBand, READABLE, readColour, readableOn, readsOnBand, textOnFill } from '../style/colour.ts';
import type { OwnText, Rgba } from '../style/colour.ts';
import { orderedNotes } from '../style/book.ts';
import type { Paint, Styles } from '../types.ts';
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

/** The fill of a paint as a colour; undefined when it has none or `none`. */
function fillOf(paint: Paint): Rgba | undefined {
  return paint.fill === undefined || paint.fill === 'none' ? undefined : readColour(paint.fill);
}

/**
 * The colour of a text on the fill of `paint` when the source gives none: the one that reads on that fill in
 * `palette` (see `textOnFill`). Undefined when the paint has no fill, or when the colours of the drawing read on it as
 * they are.
 */
export function textOn(paint: Paint, palette?: ColorTable, own?: readonly OwnText[]): string | undefined {
  if (paint.color !== undefined) return paint.color;
  const fill = fillOf(paint);
  return fill === undefined ? undefined : readableOn(fill, palette, own);
}

/** The colour of the source for a text on a band of the box: the band is not the fill, so the colour is taken only where it reads on the band. */
function onBand(paint: Paint, palette?: ColorTable): string | undefined {
  const colour = paint.color === undefined ? undefined : readColour(paint.color);
  return colour !== undefined && readsOnBand(colour, palette) ? paint.color : undefined;
}

/** A text in the colour and the weight of a paint; `onFill` is false for a text that stands on a band of the box, not on its fill. */
function textCss(paint: Paint, onFill: boolean, palette?: ColorTable, own?: readonly OwnText[]): string {
  const colour = onFill ? textOn(paint, palette, own) : onBand(paint, palette);
  return join([colour === undefined ? undefined : `fill:${colour};fill-opacity:1`, paint.bold === undefined ? undefined : `font-weight:${paint.bold ? 700 : 400}`]);
}

/** The paint of a text that stands on the face `paint` colours: its colour reads on the fill, its weight is the one asked for. */
export function textPaint(paint: Paint, palette?: ColorTable, own?: readonly OwnText[]): Paint {
  const color = textOn(paint, palette, own);
  return { ...(color === undefined ? {} : { color }), ...(paint.bold === undefined ? {} : { bold: paint.bold }) };
}

/** A contrast as the check prints it: one decimal, cut and not rounded, so that it never says more than there is. */
const shown = (ratio: number): string => (Math.floor(ratio * 10) / 10).toFixed(1);

/**
 * What the check says of a text on the fill of `paint` that the source gave no colour: nothing where it reaches the
 * contrast of body text on every face the fill may stand on in `palette`, and else how far under it stays. Only a
 * fill that lets what is under it show can stay under. `share` is how much of its opacity the drawing gives the fill
 * (a circle of a venn diagram is drawn thin).
 */
export function fillNote(paint: Paint, palette?: ColorTable, share = 1, own?: readonly OwnText[]): string | undefined {
  const whole = paint.color === undefined ? fillOf(paint) : undefined;
  const fill = whole === undefined ? undefined : { ...whole, a: whole.a * share };
  if (fill === undefined || fill.a === 1) return undefined;
  const { contrast } = textOnFill(fill, palette, own);
  return contrast >= READABLE ? undefined : `text on 'fill: ${paint.fill}' may be hard to read (contrast ${shown(contrast)})`;
}

/**
 * `styles` with what the check says of the text on each filled thing of `filled` (see `fillNote`), on the line that
 * wrote its fill. `id` is the name the styles know the thing by.
 */
export function withFillNotes(styles: Styles | undefined, filled: ReadonlyArray<{ id: string; paint: Paint; own?: readonly OwnText[] }>, palette?: ColorTable, share = 1): Styles | undefined {
  if (styles === undefined) return undefined;
  const notes = filled.flatMap(({ id, paint, own }) => {
    const text = fillNote(paint, palette, share, own);
    return text === undefined ? [] : [{ line: styles.lines?.[id]?.fill ?? 1, text }];
  });
  return notes.length === 0 ? styles : { ...styles, notes: orderedNotes([...styles.notes, ...notes]) };
}

/** What the check says of a `color` of the source that a text on the head band of its box does not take; undefined where the band text takes it. */
export function bandNote(paint: Paint, palette?: ColorTable): string | undefined {
  const colour = paint.color === undefined ? undefined : readColour(paint.color);
  if (colour === undefined || readsOnBand(colour, palette)) return undefined;
  return `'color' is not used on the head band (contrast ${shown(contrastOnBand(colour, palette))})`;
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
 * the light and in the dark scheme alike; what the paint does not name keeps the variables of the drawing. `palette`
 * holds the colours of the drawing a text colour is chosen against (the plain ones when absent), and `own` the
 * colours its texts have when the paint gives them none (`fg` when absent).
 */
export function painted(svg: string, paint: Paint | undefined, palette?: ColorTable, own?: readonly OwnText[]): string {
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
              ? textCss(paint, band === undefined, palette, own)
              : '';
    return css === '' ? tag : `${tag} style="${escapeXml(css)}"`;
  });
}

/** A paint for the marks at the ends of a line: they follow its colour, not its width or its dashes. */
export function markPaint(paint: Paint | undefined): Paint | undefined {
  return paint?.stroke === undefined || paint.stroke === 'none' ? undefined : { stroke: paint.stroke };
}
