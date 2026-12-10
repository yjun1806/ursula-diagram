import { renderHtml } from '../html.ts';
import { checkLines, fixSource, selectFrontEnd, sequenceCheckLines, spansToAnsi, spansToSvg } from '../index.ts';
import { checkDetails, styleDetails } from '../layered/details.ts';
import { paintNotes } from '../render/svg.ts';
import { orderedNotes } from '../style/book.ts';
import { themeColours } from '../style/theme-variables.ts';
import { crossings } from '../layout/check.ts';
import type { SequenceLayout } from '../sequence/model.ts';
import type { PngFonts, ResvgModule } from '../render/png.ts';
import { PNG_HINT, svgToPng } from '../render/png.ts';
import type { Layout, StyleNote } from '../types.ts';
import { UrsulaError } from '../types.ts';
import type { DrawRequest } from './args.ts';
import { errorReport, fixReport, internalReport } from './report.ts';
import { attemptWith, isTooNarrow, neededWidth, widestOf, widthHint } from './width.ts';

/** 0 drawn, 1 the text has an error, 2 wrong options, 3 too narrow, 4 a failure inside the engine. */
export type ExitCode = 0 | 1 | 2 | 3 | 4;

export interface Outcome {
  stdout: string;
  /** The PNG of `--format png`, written to standard output in place of `stdout`. */
  bytes?: Uint8Array;
  /** Why the PNG lacks text, when it does; also in `stderr` as `warning: …` lines. */
  warnings?: readonly string[];
  stderr: string;
  code: ExitCode;
}

/** What the command takes from where it runs. */
export interface Host {
  /** The PNG renderer, looked up only when a PNG is asked for; undefined when it is not installed. */
  loadPng?: () => ResvgModule | undefined;
  /** The fonts for the PNG of an SVG, and warnings when its text cannot be drawn; every system font when not given. */
  pngFonts?: (svg: string) => { fonts: PngFonts; warnings: readonly string[] };
}

/** The options of a request that reach the layout: the same for the drawing, the terminal drawing and the check. */
function layoutOptions(req: DrawRequest) {
  return {
    ...(req.width === undefined ? {} : { maxWidth: req.width }),
    ...(req.legend ? {} : { legend: false as const }),
    ...(req.composition === undefined ? {} : { composition: req.composition }),
    ...(req.detail === undefined ? {} : { detail: req.detail }),
    ...(req.quality === undefined ? {} : { quality: req.quality }),
    ...(req.charset === undefined ? {} : { charset: req.charset }),
  };
}

/** The options of a request that colour a picture. */
function colourOptions(req: DrawRequest) {
  return req.preset === undefined ? {} : { preset: req.preset };
}

/** The report on a graph: the counts, then the lines that cross and the lines that bend most. */
function graphReport(laid: Layout, src: string): string[] {
  return [...checkLines(laid), ...checkDetails(laid, src)];
}

/**
 * The layout a terminal drawing of `src` is drawn from, with the crossings of its own lines counted on its grid of
 * cells. Undefined when the diagram is drawn in a terminal without a layout of nodes and lines.
 */
function terminalLayout(src: string, req: DrawRequest): Layout | undefined {
  const laid = selectFrontEnd(src).textLayout?.(src, req.width, layoutOptions(req));
  if (laid === undefined) return undefined;
  const shown = laid.edges.filter((e) => e.invisible !== true);
  return { ...laid, diagnostics: [...laid.diagnostics.filter((d) => d.kind !== 'crossing'), ...crossings(shown)] };
}

/**
 * The lines of `--format check`: the counts of the SVG layout. With `terminal`, the report beside a terminal drawing:
 * the counts of that drawing, held to the same width.
 */
export function checkReport(src: string, req: DrawRequest, terminal = false): string {
  const cells = terminal ? terminalLayout(src, req) : undefined;
  const laid = cells ?? (selectFrontEnd(src).json(src, 'svg', layoutOptions(req)) as Layout | SequenceLayout);
  const lines =
    'edges' in laid && 'diagnostics' in laid
      ? graphReport(laid, src)
      : 'messages' in laid
        ? sequenceCheckLines(laid)
        : ['no checks for this kind of diagram'];
  // A front end may add notes about the text itself, such as a Gantt chart with no tasks.
  // Only text notes count: a sequence layout also has `notes`, the note boxes it draws.
  const notes = 'notes' in laid && Array.isArray(laid.notes) ? laid.notes.filter((n: unknown): n is string => typeof n === 'string').map((n) => `note: ${n}`) : [];
  // The styles the source wrote and the drawing leaves out, whatever kind of diagram it is.
  // A front end that gives its graph beside the layout (`{ graph, layout }`) carries them on the layout.
  const carrier: object = 'layout' in laid && typeof laid.layout === 'object' && laid.layout !== null ? laid.layout : laid;
  const own = 'styles' in carrier && carrier.styles !== undefined ? ((carrier.styles as { notes?: StyleNote[] }).notes ?? []) : [];
  const theme = themeColours(src, selectFrontEnd(src).name);
  // What a drawing of boxes and lines says of its text colours, in the colours of the preset and of the diagram itself.
  // A terminal drawing paints no fill, so it has nothing to say of them.
  const read = cells === undefined && 'nodes' in carrier && 'edges' in carrier ? paintNotes(carrier as Layout, { ...(req.preset === undefined ? {} : { preset: req.preset }), colours: theme.colours }) : [];
  // The theme variables stand above the diagram, so their notes come first.
  const styles = styleDetails([...theme.notes, ...orderedNotes([...own, ...read])]);
  return `${[...lines, ...styles, ...notes].join('\n')}\n`;
}

/** The terminal drawing as rows of plain text, and as what the command prints. */
function terminal(src: string, req: DrawRequest, width: number | undefined): { rows: string[]; out: string } {
  const frontEnd = selectFrontEnd(src);
  const opts = layoutOptions(req);
  if (req.format === 'text-svg' || (req.color && frontEnd.textSpans)) {
    const spans = frontEnd.textSpans ? frontEnd.textSpans(src, width, opts) : frontEnd.textLines(src, width, opts).map((text) => [{ text, tone: 'normal' as const }]);
    const rows = spans.map((line) => line.map((s) => s.text).join(''));
    return { rows, out: req.format === 'text-svg' ? `${spansToSvg(spans, colourOptions(req))}\n` : `${spans.map(spansToAnsi).join('\n')}\n` };
  }
  const rows = frontEnd.textLines(src, width, opts);
  return { rows, out: `${rows.join('\n')}\n` };
}

/** A terminal drawing held to `--width`: printed when it fits, else the width it needs and code 3. */
function fitted(src: string, req: DrawRequest, limit: number): Outcome {
  let drawn: { rows: string[]; out: string } | undefined;
  let refused: UrsulaError | undefined;
  try {
    drawn = terminal(src, req, limit);
    if (widestOf(drawn.rows) <= limit) return { stdout: drawn.out, stderr: '', code: 0 };
  } catch (err) {
    if (!(err instanceof UrsulaError) || !isTooNarrow(err)) throw err;
    refused = err;
  }
  const attempt = attemptWith((w) => terminal(src, req, w).rows);
  const first = drawn === undefined ? { fits: false, ...(refused?.minWidth === undefined ? {} : { minWidth: refused.minWidth }) } : { fits: false, widest: widestOf(drawn.rows) };
  const need = neededWidth(limit, first, attempt);
  const head = refused === undefined ? `error: the drawing needs ${need.sure ? '' : 'more than '}${need.sure ? need.width : need.width - 1} columns; the limit is ${limit}` : `error: ${refused.message}`;
  return { stdout: '', stderr: `${head}\n${need.sure ? widthHint(need.width) : 'hint: shorten the names, or split the diagram'}\n`, code: 3 };
}

/**
 * The report of `--check`. Beside a terminal drawing it counts that drawing, at the width it was held to; beside any
 * other format it is the same as `--format check` of the same text, whatever width was given.
 */
function sideReport(src: string, req: DrawRequest): string {
  if (req.format === 'text' || req.format === 'text-svg') return checkReport(src, req, true);
  const { width: _width, ...rest } = req;
  return checkReport(src, rest);
}

function drawing(src: string, req: DrawRequest): string {
  const frontEnd = selectFrontEnd(src);
  const opts = layoutOptions(req);
  const width = req.width;
  switch (req.format) {
    case 'html':
      return renderHtml(src, { ...(req.title === undefined ? {} : { title: req.title }), ...(width === undefined ? {} : { maxWidth: width }), ...(req.theme === undefined ? {} : { theme: req.theme }), ...colourOptions(req) });
    case 'check':
      return checkReport(src, req);
    case 'text':
    case 'text-svg':
      return terminal(src, req, width).out;
    case 'json':
      return `${JSON.stringify(frontEnd.json(src, 'svg', opts), null, 2)}\n`;
    default:
      return `${frontEnd.svg(src, { ...opts, ...colourOptions(req) })}\n`;
  }
}

/** Draws `src` as the request asks; never throws. With `fix`, or format `fixed`, it first fixes what has one reading. */
export function drawCommand(src: string, req: DrawRequest, host: Host = {}): Outcome {
  if (!req.fix && req.format !== 'fixed') return drawn(src, req, host);
  let fixed: ReturnType<typeof fixSource>;
  try {
    fixed = fixSource(src);
  } catch (err) {
    return { stdout: '', stderr: internalReport(err), code: 4 };
  }
  const named = fixReport(fixed.fixes);
  // `fixed` prints the text, fixed as far as it goes, and says whether it draws the way `check` would.
  const out = drawn(fixed.source, req.format === 'fixed' ? { ...req, format: 'check', check: false } : req, host);
  return req.format === 'fixed' ? { stdout: fixed.source, stderr: `${named}${out.stderr}`, code: out.code } : { ...out, stderr: `${named}${out.stderr}` };
}

/** The PNG of the svg drawing, in the colours of `--theme` (auto is light); code 2 when the renderer is missing. */
function png(src: string, req: DrawRequest, host: Host): Outcome {
  const resvg = host.loadPng?.();
  if (resvg === undefined) return { stdout: '', stderr: `error: ${PNG_HINT}\n`, code: 2 };
  const svg = selectFrontEnd(src).svg(src, { ...layoutOptions(req), ...colourOptions(req) });
  const chosen = host.pngFonts?.(svg);
  const bytes = svgToPng(svg, resvg, {
    theme: req.theme === 'dark' ? 'dark' : 'light',
    ...colourOptions(req),
    ...(req.scale === undefined ? {} : { scale: req.scale }),
    ...(chosen === undefined ? {} : { fonts: chosen.fonts }),
  });
  // A missing font never fails the drawing: the PNG is written and the warning says what it lacks.
  const warnings = chosen?.warnings ?? [];
  const warned = warnings.map((w) => `warning: ${w}\n`).join('');
  return { stdout: '', bytes, ...(warnings.length === 0 ? {} : { warnings }), stderr: `${warned}${req.check ? sideReport(src, req) : ''}`, code: 0 };
}

function drawn(src: string, req: DrawRequest, host: Host): Outcome {
  try {
    if (req.format === 'png') return png(src, req, host);
    if ((req.format === 'text' || req.format === 'text-svg') && req.width !== undefined) {
      const out = fitted(src, req, req.width);
      return out.code === 0 && req.check ? { ...out, stderr: sideReport(src, req) } : out;
    }
    const stdout = drawing(src, req);
    return { stdout, stderr: req.check && req.format !== 'check' ? sideReport(src, req) : '', code: 0 };
  } catch (err) {
    if (err instanceof UrsulaError && isTooNarrow(err)) return { stdout: '', stderr: `error: ${err.message}\n`, code: 3 };
    if (err instanceof UrsulaError) return { stdout: '', stderr: errorReport(err, src), code: 1 };
    return { stdout: '', stderr: internalReport(err), code: 4 };
  }
}
