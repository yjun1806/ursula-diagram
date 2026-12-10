---
description: 'A GitHub Action that draws the Mermaid of a pull request with ursula-diagram: errors on the file and line, a comment with the drawings, SVG files for a README.'
---

# GitHub Action

The repository is also a GitHub Action. It reads the Mermaid blocks of Markdown files and does up to three things
with them: it reports a text error on the file and line, it shows the drawings in one pull request comment, and it
commits one SVG per block. It runs the command that is committed in the repository, on the Node of the runner, so the
job installs nothing and starts no browser.

A Markdown file with this block:

```mermaid
flowchart LR
  md[Markdown files] --> blocks[Mermaid blocks]
  blocks --> check[Errors on the file and line]
  blocks --> comment[Pull request comment]
  blocks --> svg[SVG files, committed]
```

is drawn in the comment as:

```ursula-output --format text --width 100
flowchart LR
  md[Markdown files] --> blocks[Mermaid blocks]
  blocks --> check[Errors on the file and line]
  blocks --> comment[Pull request comment]
  blocks --> svg[SVG files, committed]
```

## Check

With no input, the action draws the Mermaid blocks of the Markdown files the pull request changed. A block whose text
is wrong becomes an error annotation on the line of the Markdown file, which GitHub shows in the Files changed tab.
The job still succeeds.

```yaml
name: Diagrams
on: pull_request
permissions:
  contents: read
  pull-requests: read
jobs:
  mermaid:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: yjun1806/ursula-diagram@v0
```

The annotation carries the message of the command, with its `did you mean` and example lines:

```text
::error file=docs/guide.md,line=13,title=Mermaid error::unsupported syntax near '--x> C[oops'%0Aexample: remind -.-> pay
```

Set `fail-on-error` to fail the job when a block has an error. Every error is reported first.

```yaml
      - uses: yjun1806/ursula-diagram@v0
        with:
          fail-on-error: true
```

## Comment on the pull request

`comment` creates one comment on the pull request and updates the same comment on every later run. It holds the
terminal drawing of each block in a code block, at `width` columns, and the errors with the lines of the Markdown
file. No image is uploaded anywhere. A comment that would pass GitHub's size limit ends with a note that says how many
blocks were left out.

```yaml
name: Diagrams
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  mermaid:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: yjun1806/ursula-diagram@v0
        with:
          comment: true
          width: 100
```

## Commit SVG files

`commit` writes one SVG per block beside the Markdown file and commits the files that changed to the branch, as
`github-actions[bot]`. Block 1 of `README.md` becomes `README.1.svg`, block 2 of `docs/guide.md` becomes
`docs/guide.2.svg`. With `svg-dir: diagrams` they go into a folder under that of the Markdown file:
`docs/diagrams/guide.2.svg`. The number is the place of the block in its file, so a block inserted above moves the
numbers of the blocks below it. When two Markdown files give the same path, as `docs/a.md` and `docs/a.mdx` do, the
file read first keeps it; the block of the other gets a warning annotation that names both files, and no SVG.

The Markdown file then shows the picture with an ordinary image, which also works where Mermaid is not drawn:

```markdown
![The flow of an order](README.1.svg)
```

Committing needs `contents: write` and a checkout of the branch itself. On a pull request `actions/checkout` checks
out a merge commit unless it is given the branch. The branch of a pull request from a fork is not in this repository,
and asking for it fails the checkout, so the example gives the branch only when the pull request comes from the
repository itself:

```yaml
name: Diagrams
on: pull_request
permissions:
  contents: write
  pull-requests: read
jobs:
  mermaid:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          ref: ${{ github.event.pull_request.head.repo.full_name == github.repository && github.head_ref || '' }}
      - uses: yjun1806/ursula-diagram@v0
        with:
          commit: true
```

To keep the pictures of a README up to date on the main branch instead, run on pushes and name the file:

```yaml
name: Diagrams
on:
  push:
    branches: [main]
    paths: ['**/*.md']
permissions:
  contents: write
jobs:
  mermaid:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: yjun1806/ursula-diagram@v0
        with:
          files: README.md
          commit: true
```

The same text always gives the same SVG, byte for byte, so a run over unchanged Markdown commits nothing. A commit
pushed with the token of the job starts no new workflow run, and the action skips a push event that its own commit
started. A block with an error keeps the SVG it had. An SVG whose block was removed is not deleted. A branch that
takes no direct pushes refuses the commit; the action then warns and the job succeeds.

## Inputs

| Input | Default | What it does |
| --- | --- | --- |
| `files` | the changed Markdown files | The Markdown files to read, one path or glob per line. `**` crosses folders, `*` stays in one, a line starting with `!` excludes. |
| `comment` | `false` | `true` creates or updates the pull request comment. |
| `width` | `100` | The columns of the terminal drawings in the comment. |
| `commit` | `false` | `true` writes the SVG files and commits those that changed. |
| `svg-dir` | the folder of the Markdown file | A folder for the SVG files, relative to the folder of each Markdown file. |
| `commit-message` | `docs: draw Mermaid diagrams as SVG` | The message of that commit. |
| `fail-on-error` | `false` | `true` fails the job when a block has a text error. |
| `token` | the token of the job | The token for the GitHub API. |

With `files` empty, a pull request reads the Markdown files it changed (`.md`, `.markdown`, `.mdx`), a push reads
those changed between the two ends of the push, and any other event reads every Markdown file of the repository.

The outputs are `blocks` (the Mermaid blocks read), `errors` (the blocks with a text error) and `committed` (`true`
when a commit was pushed).

## Permissions

| Use | Permission of the job |
| --- | --- |
| Check | `contents: read` for the checkout, `pull-requests: read` to list the changed files |
| Comment | `pull-requests: write` |
| Commit | `contents: write`, and a checkout of the branch |

## Pull requests from forks

The token of a pull request from a fork is read-only. The check and its annotations work as usual. The comment and
the commit are skipped with a notice in the log, and the job succeeds. The same happens when the job lacks the
permission for the comment. A job that commits must leave the checkout of such a pull request at its default, as the
example under [Commit SVG files](#commit-svg-files) does.

## What is read as a Mermaid block

A fenced code block whose first word after the fence is `mermaid`, with backticks or tildes, of any length, also
indented inside a list item. Mermaid shown inside a longer fence, as an example of Markdown, is left alone. Blocks
inside block quotes are not read. Neither is a block that Markdown does not show as a code block: a fence inside an
HTML comment (`<!-- … -->`), or one indented four or more spaces past the margin or the text of its list item, which
is indented code. The runner needs Node 22 or later; the runners GitHub hosts have it.
