---
description: 'Change the colours of a Mermaid SVG drawn by ursula: each colour is a CSS variable with a light and a dark value. Two presets: monochrome and blueprint.'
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
## Colours written in the diagram

Mermaid's style lines colour single boxes and lines: `classDef` with `class` or `:::`, `style`, and `linkStyle` in a
flowchart. ursula applies them in flowchart, swimlane, state, class, ER, requirement and use case diagrams, and in
block, treemap, quadrant chart and venn diagrams as [listed below](#in-the-other-diagrams).

```mermaid
flowchart LR
  draft[Draft]:::done --> review{Review} --> ship[Ship]
  classDef done fill:#dcefdc,stroke:#437746
  style ship fill:#102040,stroke-width:3px
  linkStyle 1 stroke:#c33,stroke-dasharray:4 3
```

```drawing
flowchart LR
  draft[Draft]:::done --> review{Review} --> ship[Ship]
  classDef done fill:#dcefdc,stroke:#437746
  style ship fill:#102040,stroke-width:3px
  linkStyle 1 stroke:#c33,stroke-dasharray:4 3
```

Six properties are applied; every other one is read and left out.

| Property | Applies to | Value |
| --- | --- | --- |
| `fill` | the face of a box, a subgraph or a boundary | a hex colour, a colour name, `rgb()`, `hsl()`, or `none` |
| `stroke` | the outline of a box, or a line and its arrowhead | the same |
| `color` | the text of a box, or the label of a line | a colour |
| `stroke-width` | an outline or a line | a number of pixels, `4` or `4px` |
| `stroke-dasharray` | an outline or a line | lengths of dashes and gaps, `5 5` |
| `font-weight` | the text | `bold`, `normal` or `100` to `900` |

A colour written in the diagram is written on the element itself, so it is the same in the light and in the dark
scheme; everything else keeps following the variables above. A box with an opaque `fill` and no `color` gets a text
colour that reaches 4.5:1 on that fill: the light or the dark text colour of the drawing, whichever has the higher
contrast, and black or white on the few fills where neither reaches it. A fill that lets the page show through, such
as `#33336699`, is painted as written, and a drawing cannot know what it will stand on. Its text is chosen against the
faces a box can stand on in the light and in the dark scheme, and where no colour reaches 4.5:1 on all of them the
check says so: `style: line N: text on 'fill: #33336699' may be hard to read (contrast X)`.

The head band of a class, an entity or a requirement keeps its own colour. The name on it stands on the band, not on
the fill, so it takes a `color` of the diagram only when that colour reaches 4.5:1 on the band in the light and in the
dark scheme. One SVG serves both schemes, and the band is light in one and dark in the other, so with the colours above
and with a preset no colour does: the name keeps the text colour of the band, and the check says
`style: line N: 'color' is not used on the head band (contrast X)`. A `primaryColor` among the
[theme variables](#theme-variables) makes the band one colour in both schemes, and a `color` that reads on it is used.

In a terminal, the name of a styled box is bold and, with `--color`, in the accent colour. The characters of the
drawing do not change.

### In the other diagrams

A diagram that is not made of boxes and lines takes the same six properties where it has something to colour.

| Diagram | What a style colours |
| --- | --- |
| block | `style`, `classDef` and `class` colour a block or a group of blocks |
| treemap | `classDef` with `:::` colours a tile; a class on a group colours the tiles under it |
| quadrant chart | `color`, `stroke-color` and `stroke-width` of a point, or of its class, colour its dot |
| venn | `style` colours the circle of a set; an overlap (`style A,B`) and a text take the `color` and `font-weight` of their words |
| mindmap, tree view | neither can define a class: `:::highlight` of a tree view is drawn, and the check names every other class |

```mermaid
block
  columns 3
  Frontend space Backend
  Frontend --> Backend
  classDef front fill:#dcefdc,stroke:#437746
  class Frontend front
  style Backend fill:#102040,stroke-width:3px
```

```drawing
block
  columns 3
  Frontend space Backend
  Frontend --> Backend
  classDef front fill:#dcefdc,stroke:#437746
  class Frontend front
  style Backend fill:#102040,stroke-width:3px
```

The circle of a venn set is drawn thin so that the overlaps show; a `fill` gives it the colour, at the same thinness.

The check names what the drawing left out, each with its line. This text asks for an `opacity` that is not applied:

```mermaid
flowchart LR
  draft[Draft]:::faded --> ship[Ship]
  classDef faded fill:#dcefdc,opacity:0.6
```

```ursula-output --format check
flowchart LR
  draft[Draft]:::faded --> ship[Ship]
  classDef faded fill:#dcefdc,opacity:0.6
```

## Theme variables {#theme-variables}

A Mermaid diagram can carry colours for the whole drawing in `themeVariables`, in the `config` of its front matter or
in an `%%{init: …}%%` line (the line wins where both name a variable). ursula takes the variables that mean the same
as one of its own colours:

| Mermaid variable | Colour of the drawing | What it colours |
| --- | --- | --- |
| `primaryColor` | `--ursula-surface` | the face of a box |
| `primaryTextColor` | `--ursula-fg` | names and bodies |
| `textColor` | `--ursula-fg` | the same, where no `primaryTextColor` is written |
| `primaryBorderColor` | `--ursula-border` | the outline of a box |
| `lineColor` | `--ursula-line` | a line between boxes and its arrowhead |
| `background` | `--ursula-bg` | the ground of a diagram of boxes and lines |

```mermaid
---
config:
  themeVariables:
    primaryColor: '#dcefdc'
    primaryBorderColor: '#437746'
    lineColor: '#437746'
---
flowchart LR
  draft[Draft] -->|send| review{Review} --> ship[Ship]
```

```drawing
---
config:
  themeVariables:
    primaryColor: '#dcefdc'
    primaryBorderColor: '#437746'
    lineColor: '#437746'
---
flowchart LR
  draft[Draft] -->|send| review{Review} --> ship[Ship]
```

A value is a colour as in a style line: a hex colour, a colour name, `rgb()` or `hsl()`. The colour is set on the
drawing itself, so a diagram with theme variables looks the same in the light and in the dark scheme for those
colours, and they win over a [preset](#presets) and over variables set in the page's CSS. They apply to `svg`, `html`
and `png`; a terminal drawing does not change.

A `primaryColor` fixes the face of every box, so what stands on it or beside it can no longer follow the colour
scheme. ursula then fixes the rest to match, unless the diagram names it:

- the text takes `primaryTextColor`, or else the light or the dark text colour, whichever reads on the face (4.5:1 or
  more);
- the ground, the lines, the outlines and the second-line text take the values of the scheme that text belongs to: the
  light scheme for a dark text, the dark one for a light text;
- the head bands and the label chips become a step away from the face on which the text still reads, and the faces of
  boundaries take the values of the same scheme as the ground.

A `primaryColor` that lets the page show through is not applied, and the check names it; the other variables still
are.

Every other variable is read and not applied, and the check names it with its line. That includes the variables of
one diagram type, such as `git0`, `cScale0`, `pieOuterStrokeWidth` or `xyChart.plotColorPalette`, and `fontFamily`:
a drawing is measured in its own font. A radar chart reads `cScale0` and the following ones and `radar.curveOpacity`
by itself, in the front matter or in an `%%{init: …}%%` line, and the check names a `cScale` value that is not a
colour.

```ursula-output --format check
---
config:
  themeVariables:
    lineColor: '#437746'
    fontFamily: Georgia
---
flowchart LR
  draft[Draft] --> ship[Ship]
```
