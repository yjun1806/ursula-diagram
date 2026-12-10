---
description: 'Change the colours of a Mermaid SVG drawn by ursula: every colour is a CSS variable with a light and a dark value, so the drawing follows its page; two presets, monochrome and blueprint, are ready to pick.'
---

# Colours

An SVG drawing reads every colour from a CSS variable and carries the value as a fallback, so it looks right on its
own and follows a page that sets the variables. Each has a light and a dark value; the dark one applies under
`prefers-color-scheme: dark`.

```css
:root {
  --ursula-accent: #0b6e4f;
  --ursula-start-fill: #bfe3d0;
}
```

<ColourTable />

## Presets {#presets}

A preset is a set of colour variables chosen by name. It changes colours only: the shapes, corner radii, head bands,
port rings and line widths of a drawing stay as they are. With a preset, the value each variable falls back to in the
drawing is the preset's, and setting a variable in CSS still wins.

| Preset | Look |
| --- | --- |
| `monochrome` | Greys only, with no hue. The accent is black on a light page and white on a dark one. |
| `blueprint` | A pale blue sheet with navy lines in light; a deep blue ground with pale lines in dark. |

Pick one with `--preset` on the command, `preset` in the library and in the MCP `render` tool. It applies to `svg`,
`text-svg`, `html` and `png`; the terminal `text` keeps its tones. `--theme` still chooses light or dark for `html` and
`png`.

```bash
ursula-diagram flow.mmd --preset blueprint > flow-blueprint.svg
```

An unknown name ends with code 2 and the usage line, and the library throws a `UrsulaError` that lists the presets.

Each preset below is drawn by the command now, in light and in dark, with the CSS text it stands for. The CSS lists
only the colours the preset changes, plus `--ursula-paper`, the page colour behind a drawing that `html` and `png`
paint. Copy it into a style sheet and edit a value to make a preset of your own.

### monochrome {#preset-monochrome}

<PresetDrawings name="monochrome" />

```ursula-preset monochrome
```

### blueprint {#preset-blueprint}

<PresetDrawings name="blueprint" />

```ursula-preset blueprint
```

The tables are in the library as `PRESETS`, and `presetCss(name)` writes one as the CSS above:

```ts
import { PRESETS, presetCss } from 'ursula-diagram';

const css = presetCss('blueprint');
```

Both presets keep text at 4.5:1 or more against the face it sits on, and lines and outlines at 3:1 or more, in light
and in dark. A test holds them to it. The eight chart series of `monochrome` differ in lightness alone, so a chart with
many series needs its legend or labels to tell them apart.
