# Changelog

What changed in each version of the `ursula-diagram` package: the command, the library, the agent skill and the MCP
server. The documentation site changes with every merge and is not listed. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [semver](https://semver.org/). What is
planned next is on the [roadmap](https://yjun1806.github.io/ursula-diagram/roadmap).

## Unreleased

## 0.2.5 (2026-12-11)

### Added

- A GitHub Action (`uses: yjun1806/ursula-diagram@v0`) draws the Mermaid blocks of the Markdown files a pull request changed: it reports a text error on the file and line, can show the terminal drawings in one pull request comment, and can commit one SVG per block. [#90](https://github.com/yjun1806/ursula-diagram/pull/90)
- Docs build plugins inside the package: `ursula-diagram/markdown-it` (VitePress) and `ursula-diagram/remark` (Docusaurus, Astro, Next.js MDX) draw every `mermaid` code block of a site as an inline SVG at build time. A block that cannot be drawn prints a warning with the file, the line and the error and stays a code block; `onError: 'throw'` stops the build. Options: `lang`, `className`, `onError`, `maxWidth`, `legend`. [#92](https://github.com/yjun1806/ursula-diagram/pull/92)
- Colour presets `monochrome` (greys only) and `blueprint` (a blue ground with pale lines), each with a light and a dark value: `--preset <name>` on the command, `preset` on `render`, `renderHtml`, `renderPng` and `renderTextSvg`, and `preset` of the MCP `render` tool. A preset changes colours only and applies to `svg`, `text-svg`, `html` and `png`; the terminal text is unchanged. The library exports the tables as `PRESETS` and `presetCss(name)` writes one as CSS to copy and edit. [#93](https://github.com/yjun1806/ursula-diagram/pull/93)
- Mermaid's style lines are drawn in flowchart, swimlane, state, class, ER, requirement and use case diagrams: `classDef`, `class`, `:::`, `style` and, in a flowchart, `linkStyle` apply `fill`, `stroke`, `color`, `stroke-width`, `stroke-dasharray` and `font-weight` to the SVG, the same in the light and the dark scheme. A filled box without a text colour gets one that reads on its fill (4.5:1 or more). In a terminal the name of a styled box is bold and, with `--color`, in the accent colour (a new span tone, `accent-bold`); the characters do not change. `--format check` and `--check` name each style that was left out with its line, such as `style: line 3: 'opacity' is not applied`. Until now these lines were read and ignored. [#97](https://github.com/yjun1806/ursula-diagram/pull/97)
- Mermaid's style lines are drawn in block, treemap, quadrant chart and venn diagrams too. A block or a group takes `style`, `classDef` and `class`; a treemap tile takes its `:::` class, and a class on a group colours the tiles under it; a quadrant point takes its `color`, `stroke-color` and `stroke-width` as written (until now the nearest palette colour, and no outline); a venn set takes `style` on its circle, an overlap and a text on their words. A mindmap and a tree view cannot define a class, so the check names each class they do not draw. The check lists what was left out in these diagrams as well. [#100](https://github.com/yjun1806/ursula-diagram/pull/100)
- Mermaid's `themeVariables`, in the front-matter `config` or an `%%{init}%%` line, colour the whole drawing: `primaryColor`, `primaryTextColor` (or `textColor`), `primaryBorderColor`, `lineColor` and `background` set the matching colour of the drawing in `svg`, `html` and `png`, the same in the light and the dark scheme, and win over a preset. A `primaryColor` without a text colour gets a text that reads on it (4.5:1 or more), and the ground, lines and bands are fixed to match. Every other variable is named by the check with its line, such as `style: line 5: theme variable 'git0' is not applied`. [#101](https://github.com/yjun1806/ursula-diagram/pull/101)

### Changed

- `--check` beside `--format text` or `text-svg` counts the crossings and bends of the terminal drawing itself, at the width it was drawn in, and no longer ends with a note that it read the SVG layout. `--format check` and `--check` beside the other formats count the SVG layout as before. The MCP `render` tool with `check` does the same. [#94](https://github.com/yjun1806/ursula-diagram/pull/94)
- A terminal drawing makes each box as wide as its own text instead of as wide as the widest box, and closes the columns that frees, so one long label no longer widens every box. The drawing is kept as before where narrower boxes would break a line, cross more lines or raise any other breakage count. Boxes with compartments, a note beside a box and drawings with nested groups keep their widths. Whether a drawing fits `--width` is still tried with every box as wide as the widest, so a width between the two may be refused or folded though the drawing with boxes of their own width would fit. [#96](https://github.com/yjun1806/ursula-diagram/pull/96)
- `--fix` moves kanban metadata (`@{ … }`) written on a line of its own under its card to the end of that card, on every such line at once, and the error for that mistake says what is wrong. [#95](https://github.com/yjun1806/ursula-diagram/pull/95)

### Fixed

- The docs build plugins (`ursula-diagram/markdown-it`, `ursula-diagram/remark`) keep several drawings on one page apart: each drawing's style sheet applies only inside it and its ids are its own. Until now a later drawing's rules restyled an earlier one of another diagram type, and markers and clip paths resolved to the first drawing on the page. [#104](https://github.com/yjun1806/ursula-diagram/pull/104)
- A class diagram reads a generic class with a space in its type list, such as `class Registry~K, V~`. [#95](https://github.com/yjun1806/ursula-diagram/pull/95)
- A terminal drawing counts an emoji as two cells, so a box whose label has an emoji keeps its right border in line. An emoji that is a plain symbol by default (⚠, ❤) counts one cell and two with U+FE0F after it; a flag, a keycap written with U+FE0F (1️⃣) and an emoji joined from several count two and are never cut apart. [#89](https://github.com/yjun1806/ursula-diagram/pull/89)
- A terminal drawing keeps a blank cell between an upright line and a box it passes, between two upright lines, and between two arrowheads into one side of a box, where it drew `╯│`, `││` or `▲▲`: a blank column goes in between the two, or the line moves a cell along the side of its box. A line that ran along the top or the bottom border of a box it does not join gets a blank row between them. The C4 examples at 80 columns and the use case examples no longer draw such pairs. A drawing stays as before where the change would break a line, cross more lines or raise any other breakage count. [#99](https://github.com/yjun1806/ursula-diagram/pull/99)
- Taking lines apart in a terminal drawing (the blank cell above) no longer makes a large drawing many times slower: a flowchart of forty boxes at 200 columns took 24 s and takes 3 s. The step tries its changes within a fixed count of cells, so a drawing of about forty boxes or more has only its first pairs taken apart and keeps the rest side by side. A line moved aside no longer runs into another line of the same box, where three lines out of one box were drawn as one line that forks (`┤`), and a column the step opens leaves the legend as it is written. [#107](https://github.com/yjun1806/ursula-diagram/pull/107)
- A name on the head band of a styled class, entity or requirement box takes a `color` of the diagram only when it reaches 4.5:1 on the band in the light and the dark scheme, and keeps the band's text colour otherwise; white on the light band could not be read. A style line with an unclosed double quote ends at the end of its line and no longer takes the lines below into its value. [#100](https://github.com/yjun1806/ursula-diagram/pull/100)
- The GitHub Action closes six gaps: a file or branch name can no longer write a workflow command into the log of the job; a comment that someone else posted with the action's hidden marker is left alone, and the action creates and updates its own; a fence inside an HTML comment or indented as code is not read as a Mermaid block; two Markdown files that give the same SVG path (`docs/a.md` and `docs/a.mdx`) no longer write over each other, the second gets a warning instead; the link of a file whose name holds `#` or `?` leads to the file; and the documented commit workflow no longer fails at checkout for a pull request from a fork. [#103](https://github.com/yjun1806/ursula-diagram/pull/103)
- `--fix` moves kanban metadata on a line of its own only when the line above is a card and the metadata is indented deeper than that card. It no longer moves it onto a column, where the drawing lost it without an error, nor picks the card above when the metadata stands at the indentation of the cards and may belong to the next one; those texts keep their error with its line. [#105](https://github.com/yjun1806/ursula-diagram/pull/105)
- A colour in a style line or a theme variable is read only in a notation a browser takes: `rgb(0%, 0, 0)`, `rgb(1 2 3, 0.5)`, `rgba(0,0,0 / 50%)` and `rgb(0,0,1.)` are no longer applied, and `hsl(120 100 25)`, `rgb(1e2 0 0)` and hues in `turn`, `rad` and `grad` are. Every colour is written into the SVG as `#rrggbb` or `#rrggbbaa`, never as the text of the source, so a styled drawing's SVG changes in notation only. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- The text on a `fill` that lets the page show through is chosen against every face the box can stand on, in the light and in the dark scheme and under the preset and theme variables in use. Where no colour reaches 4.5:1, the check says `text on 'fill: …' may be hard to read (contrast X)`. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- A `primaryColor` theme variable also fixes the faces of boundaries and their label chips, so the name of a C4 boundary no longer disappears on a dark face. A `primaryColor` that is not opaque is not applied and the check names it, instead of dropping every theme variable without a word. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- The check names the line a theme variable is written on when an earlier line holds the same key, and says `'color' is not used on the head band (contrast X)` when the name on the head band of a class, entity or requirement box keeps the band's text colour. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- The `SVG` and `PNG` save buttons of an HTML page keep the colours of the diagram's theme variables. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- A use case diagram with an unclosed quote in a style line is drawn, and the check names the value. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- A radar chart reads `cScale0` and the following variables from an `%%{init}%%` line and in any colour notation, and the check names a value that is not a colour. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- `linkStyle default` lies under the style of a numbered link wherever the two lines stand, and a later `linkStyle` for the same link replaces the earlier one, as in Mermaid. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)

## 0.2.4 (2026-11-27)

### Fixed

- The agent skill tells the agent to write the full `node …/scripts/ursula.mjs` command in each call instead of a shell variable, which zsh does not split into words, so the first drawing no longer fails. [#84](https://github.com/yjun1806/ursula-diagram/pull/84)
- Legends write their captions in Korean (흐름, 요청, 대기; 호출, 응답, 비동기, 실패) when more words of the diagram are in Hangul than in Latin letters, instead of always Flow, Pending, Call, Reply. Captions given through the `legend` option still win. [#85](https://github.com/yjun1806/ursula-diagram/pull/85)
- A line drawn again onto a free face of its box after the drawing is chosen keeps 24 px from the boxes it passes, where it kept 6 px, so a state transition no longer runs along an unrelated state; a label no longer stands flush against a box its line passes. [#86](https://github.com/yjun1806/ursula-diagram/pull/86)
- A flowchart drawn in pixels keeps the flow its text starts with on the first row when a longer flow written after it feeds into it, instead of pushing the first flow below. [#87](https://github.com/yjun1806/ursula-diagram/pull/87)

## 0.2.3 (2026-11-26)

### Added

- `ursula-diagram update` checks npm for a newer version and prints the command that updates this install (global npm, pnpm or bun, a project, npx or the agent skill); `--yes` runs it for a global install. It is the only command that uses the network, and ends with the new code 5 when npm cannot be reached. [#78](https://github.com/yjun1806/ursula-diagram/pull/78)
- The package installs the command under the short name `ud` as well. [#78](https://github.com/yjun1806/ursula-diagram/pull/78)

### Changed

- An unknown option prints `error: unknown option --x` and a `did you mean` when an option is near; `--engine`, `--no-questions` and `--no-elbows` say they were removed in 0.2.2 and why. [#78](https://github.com/yjun1806/ursula-diagram/pull/78)

## 0.2.2 (2026-11-26)

### Changed

- The json of a class diagram takes `maxWidth`, `composition` and `quality` like its svg, and the json of a requirement diagram takes `quality`, so `--check` describes the drawn layout. [#72](https://github.com/yjun1806/ursula-diagram/pull/72)
- The SVG of every diagram type, and the HTML page around it, use the system font stack (`-apple-system, BlinkMacSystemFont, 'Segoe UI', …`); pie, gantt, sequence and the other chart types named IBM Plex Sans KR first. [#73](https://github.com/yjun1806/ursula-diagram/pull/73)

### Removed

- The second flowchart layout engine: the `--engine` option and the `engine` option of the library (`LayoutOptions`, `RenderOptions`, `TextOptions`, `renderText`, `renderTextSpans`, `renderTextSvg`), and the `laneAxis` option of `LayoutOptions` that only it read. Every drawing stays the same. [#70](https://github.com/yjun1806/ursula-diagram/pull/70)
- The `--no-questions` and `--no-elbows` options, and the `questions` and `elbows` options of the library (`RenderOptions`, `TextOptions`, `LayoutOptions`, the renderText family). [#72](https://github.com/yjun1806/ursula-diagram/pull/72)

### Fixed

- Block terminal drawings keep their columns when two labels with wide characters (Korean, for one) overlap: writing over half of a wide character clears its other half. [#74](https://github.com/yjun1806/ursula-diagram/pull/74)

## 0.2.1 (2026-11-26)

### Fixed

- `--version` and `-v` print the version. [#61](https://github.com/yjun1806/ursula-diagram/pull/61)

## 0.2.0 (2026-11-26)

### Added

- PNG output with `--format png`, through the optional renderer `@resvg/resvg-js`; the default install keeps 0 runtime dependencies. [#46](https://github.com/yjun1806/ursula-diagram/pull/46)
- `ursula-diagram mcp`, an MCP server with the `render`, `check` and `syntax` tools. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- `ursula-diagram syntax [type]` prints a short example and the rules of a diagram type. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- `--check` prints the check on stderr next to any drawing, and `--format check` names the crossing lines with their source lines. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- Exit codes: 0 drawn, 1 text error, 2 usage, 3 too narrow, 4 engine failure. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- `--fix` and `--format fixed` fix a misspelt header or keyword and a flowchart `->`; `fixSource` in the library. [#13](https://github.com/yjun1806/ursula-diagram/pull/13)
- `--color` tones for flowchart, class, state, ER, requirement, C4, use case and architecture terminal drawings. [#44](https://github.com/yjun1806/ursula-diagram/pull/44), [#52](https://github.com/yjun1806/ursula-diagram/pull/52)

### Changed

- Errors show the source line with a `^` under the column, a `did you mean`, a hint and an example. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- `text` and `text-svg` with `--width` fail with exit code 3 and the width that fits instead of printing past the limit. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- Terminal boxes have rounded corners, and side-by-side arrowheads are kept apart. [#19](https://github.com/yjun1806/ursula-diagram/pull/19)
- Faster terminal drawings, winning back most of the time rounded boxes added. [#39](https://github.com/yjun1806/ursula-diagram/pull/39), [#41](https://github.com/yjun1806/ursula-diagram/pull/41), [#43](https://github.com/yjun1806/ursula-diagram/pull/43), [#45](https://github.com/yjun1806/ursula-diagram/pull/45), [#48](https://github.com/yjun1806/ursula-diagram/pull/48), [#50](https://github.com/yjun1806/ursula-diagram/pull/50)
- C4 tags and boundaries read in words (`Database · external`, `System boundary`), not macro names. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- A wide left-to-right ER drawing is set down the page when that is narrower. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- The agent skill is 17% shorter and says that a drawing that exits 0 needs no re-check. [#49](https://github.com/yjun1806/ursula-diagram/pull/49)
- A PNG reads only the font files it needs, and the command warns when no font is found. [#58](https://github.com/yjun1806/ursula-diagram/pull/58)

### Fixed

- A Gantt chart without tasks draws as an empty frame, so all 531 examples in the Mermaid docs draw. [#4](https://github.com/yjun1806/ursula-diagram/pull/4)
- `A:::hot-->B` reads; `:::` took the first hyphens of the arrow. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- Thick links (`==>`) are drawn thick in SVG. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- Side-by-side subgraph columns in a terminal drawing are divided by a dashed rule. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- The check no longer prints `note: [object Object]` for the notes of a sequence diagram. [#54](https://github.com/yjun1806/ursula-diagram/pull/54)

## 0.1.1 (2026-11-25)

### Added

- The command is also installed as `ursula-diagram`, so `npx ursula-diagram` works.

### Changed

- Published from CI with npm provenance; the package links its repository and issues.

## 0.1.0 (2026-11-25)

### Added

- Draws all 35 Mermaid diagram types as inline SVG and as terminal text, with no browser and no runtime dependencies.
- Terminal drawings in ASCII only (`--charset ascii`) or as an SVG that keeps its columns (`--format text-svg`).
- An agent skill (`skills/ursula`) that carries the command as one file.
