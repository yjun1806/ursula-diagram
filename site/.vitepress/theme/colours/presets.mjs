// The colour presets for the Colours pages, read from the engine at build time: each preset's variables in both
// schemes, and the drawings the built command draws with it. Nothing here is pasted, so a preset that changes shows
// the new colours on the next build.
import { cliOutput } from '../../../../scripts/docs/cli.mjs';
import { colorsOf, PRESET_NAMES, presetNamed } from '../../../../src/render/colors.ts';

/** What each preset is for, in English and Korean. */
export const SUMMARIES = {
  monochrome: {
    en: 'Greys only, with no hue. The accent is black on a light page and white on a dark one.',
    ko: '색조 없이 회색만 씁니다. 강조는 밝은 바탕에서 검정, 어두운 바탕에서 흰색입니다.',
  },
  blueprint: {
    en: 'A pale blue sheet with navy lines in light, a deep blue ground with pale lines in dark.',
    ko: '밝은 모드는 옅은 파랑 도면에 남색 선, 어두운 모드는 짙은 파랑 바탕에 밝은 선입니다.',
  },
};

/** The drawings each preset is shown with: a flowchart, and a chart that uses all eight series. */
const SOURCES = [
  {
    id: 'flowchart',
    text: 'flowchart TD\n  order([Order placed]) --> pay{Paid?}\n  pay -->|yes| pick[Pick items]\n  pay -->|no| remind[Send reminder]\n  remind --> pay\n  pick --> ship([Ship])',
  },
  {
    id: 'pie',
    text: 'pie title Series\n  "a" : 8\n  "b" : 7\n  "c" : 6\n  "d" : 5\n  "e" : 4\n  "f" : 3\n  "g" : 2\n  "h" : 1',
  },
];

/**
 * The SVG with every id it defines (the arrowheads) renamed by `suffix`. Drawings of one page share a document, and a
 * `url(#id)` reaches the first element with that id, so each drawing needs ids of its own to keep its own colours.
 */
function withIds(svg, suffix) {
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  return ids.reduce((text, id) => text.split(`id="${id}"`).join(`id="${id}${suffix}"`).split(`url(#${id})`).join(`url(#${id}${suffix})`), svg);
}

/** `{ name, summary, light, dark, drawings }` for every preset; `light` and `dark` hold every colour variable of a drawing. */
export function presetRows() {
  return PRESET_NAMES.map((name) => {
    const table = colorsOf(name);
    const paper = presetNamed(name).paper;
    const scheme = (mode) => ({ ...Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v[mode]])), paper: paper[mode] });
    return {
      name,
      summary: SUMMARIES[name],
      light: scheme(0),
      dark: scheme(1),
      drawings: SOURCES.map((s) => {
        const svg = cliOutput(['--format', 'svg', '--preset', name], `${s.text}\n`, 0, `the ${name} preset`);
        return { id: s.id, light: withIds(svg, `-${name}-${s.id}-light`), dark: withIds(svg, `-${name}-${s.id}-dark`) };
      }),
    };
  });
}
