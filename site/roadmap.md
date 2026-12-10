---
description: 'What ursula-diagram plans next: Mermaid styling, docs build plugins, a GitHub Action and tidier terminal drawings. Each item links to its GitHub issue.'
---

# Roadmap

What ursula plans to support next. Each item is a GitHub issue, and the issue is where the work is discussed and
tracked; this page lists them. There are no dates. To suggest something, [open an issue](https://github.com/yjun1806/ursula-diagram/issues/new).

All open roadmap items: [issues labelled `roadmap`](https://github.com/yjun1806/ursula-diagram/issues?q=is%3Aissue%20state%3Aopen%20label%3Aroadmap). What has shipped is in the [changelog](/changelog).

## Planned

- Apply Mermaid styling (`classDef`, `class`, `style`, `:::`) in block, treemap, quadrant chart, venn, mindmap and tree view diagrams, and map `themeVariables` to the colours of a drawing; today they are read and ignored there. [#24](https://github.com/yjun1806/ursula-diagram/issues/24)
- Tidier terminal drawings. [#30](https://github.com/yjun1806/ursula-diagram/issues/30)
  - A blank row between two level lines that run in neighbouring rows, as under the actors of a use case diagram.

## In progress

Nothing at the moment.

## Not planned

- Syntax of ursula's own beyond Mermaid. ursula reads Mermaid so that any text an agent writes also works in Mermaid and on GitHub.
- An editor where you drag boxes around. ursula draws text written by agents; a change goes back into the text.
