---
description: 'Markdown 파일의 Mermaid 블록을 ursula-diagram으로 그리는 GitHub Action입니다. 오류를 파일과 줄에 표시하고, 풀 리퀘스트 댓글에 그림을 싣고, README에 쓸 SVG 파일을 커밋합니다.'
---

# GitHub Action

이 저장소는 GitHub Action이기도 합니다. Markdown 파일의 Mermaid 블록을 읽어 세 가지 일을 합니다. 글 오류를 파일과
줄에 표시하고, 풀 리퀘스트 댓글 하나에 그림을 싣고, 블록마다 SVG 파일 하나를 커밋합니다. 저장소에 커밋된 명령을
러너의 Node로 그대로 실행하므로, 작업은 아무것도 설치하지 않고 브라우저도 띄우지 않습니다.

Markdown 파일에 이런 블록이 있으면

```mermaid
flowchart LR
  md[Markdown files] --> blocks[Mermaid blocks]
  blocks --> check[Errors on the file and line]
  blocks --> comment[Pull request comment]
  blocks --> svg[SVG files, committed]
```

댓글에는 이렇게 그려집니다.

```ursula-output --format text --width 100
flowchart LR
  md[Markdown files] --> blocks[Mermaid blocks]
  blocks --> check[Errors on the file and line]
  blocks --> comment[Pull request comment]
  blocks --> svg[SVG files, committed]
```

## 점검

입력을 주지 않으면 풀 리퀘스트가 바꾼 Markdown 파일의 Mermaid 블록을 그려 봅니다. 글이 틀린 블록은 Markdown 파일의
그 줄에 오류 주석으로 붙고, GitHub가 Files changed 탭에 보여 줍니다. 작업은 그래도 성공합니다.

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

주석에는 명령이 내는 메시지가 `did you mean`과 예시 줄까지 그대로 실립니다.

```text
::error file=docs/guide.md,line=13,title=Mermaid error::unsupported syntax near '--x> C[oops'%0Aexample: remind -.-> pay
```

블록에 오류가 있을 때 작업을 실패시키려면 `fail-on-error`를 켭니다. 모든 오류를 먼저 알린 뒤에 실패합니다.

```yaml
      - uses: yjun1806/ursula-diagram@v0
        with:
          fail-on-error: true
```

## 풀 리퀘스트에 댓글 달기

`comment`를 켜면 풀 리퀘스트에 댓글 하나를 만들고, 다음 실행부터는 같은 댓글을 고칩니다. 댓글에는 블록마다 `width`
칸으로 그린 터미널 그림이 코드 블록으로 실리고, 오류는 Markdown 파일의 줄 번호와 함께 실립니다. 그림 파일을 어디에도
올리지 않습니다. 댓글이 GitHub의 크기 제한을 넘게 되면 남은 블록을 싣지 않고, 몇 개를 뺐는지 끝에 적습니다.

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

## SVG 파일 커밋하기

`commit`을 켜면 블록마다 SVG 파일 하나를 Markdown 파일 옆에 쓰고, 바뀐 파일을 `github-actions[bot]` 이름으로 그
브랜치에 커밋합니다. `README.md`의 첫째 블록은 `README.1.svg`가 되고, `docs/guide.md`의 둘째 블록은
`docs/guide.2.svg`가 됩니다. `svg-dir: diagrams`를 주면 Markdown 파일이 있는 폴더 아래의 그 폴더에 씁니다
(`docs/diagrams/guide.2.svg`). 번호는 블록이 파일에서 몇 번째인지이므로, 위에 블록을 끼워 넣으면 그 아래 블록의
번호가 밀립니다. `docs/a.md`와 `docs/a.mdx`처럼 두 Markdown 파일의 경로가 같아지면 먼저 읽은 파일이 그 경로를
갖습니다. 다른 파일의 블록에는 두 파일 이름을 적은 경고 주석을 붙이고 SVG를 쓰지 않습니다.

Markdown 파일에서는 보통의 이미지로 그 그림을 보여 줍니다. Mermaid를 그려 주지 않는 곳에서도 보입니다.

```markdown
![The flow of an order](README.1.svg)
```

커밋하려면 `contents: write` 권한이 있어야 하고, 브랜치 자체를 체크아웃해야 합니다. 풀 리퀘스트에서
`actions/checkout`은 브랜치를 알려 주지 않으면 병합 커밋을 체크아웃합니다. 포크에서 온 풀 리퀘스트의 브랜치는 이
저장소에 없어서 그 브랜치를 달라고 하면 체크아웃이 실패합니다. 그래서 아래 예시는 풀 리퀘스트가 이 저장소에서 왔을
때만 브랜치를 알려 줍니다.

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

README의 그림을 main 브랜치에서 늘 새로 그려 두려면 push에서 실행하고 파일을 지정합니다.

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

같은 글은 언제나 바이트까지 같은 SVG가 되므로, Markdown이 바뀌지 않았으면 아무것도 커밋하지 않습니다. 작업의 토큰으로
push한 커밋은 새 워크플로 실행을 시작하지 않고, Action은 자기 커밋이 시작한 push 이벤트를 건너뜁니다. 오류가 있는
블록은 전에 있던 SVG를 그대로 둡니다. 블록을 지워도 그 SVG 파일은 지우지 않습니다. 직접 push를 받지 않는 브랜치는
이 커밋을 거절합니다. 그때 Action은 경고를 남기고 작업은 성공합니다.

## 입력

| 입력 | 기본값 | 하는 일 |
| --- | --- | --- |
| `files` | 바뀐 Markdown 파일 | 읽을 Markdown 파일입니다. 한 줄에 경로나 글롭 하나를 적습니다. `**`는 폴더를 건너가고 `*`는 한 폴더 안에 머물며, `!`로 시작하는 줄은 뺍니다. |
| `comment` | `false` | `true`이면 풀 리퀘스트 댓글을 만들거나 고칩니다. |
| `width` | `100` | 댓글에 싣는 터미널 그림의 칸 수입니다. |
| `commit` | `false` | `true`이면 SVG 파일을 쓰고 바뀐 것을 커밋합니다. |
| `svg-dir` | Markdown 파일이 있는 폴더 | SVG 파일을 둘 폴더입니다. Markdown 파일마다 그 파일이 있는 폴더를 기준으로 합니다. |
| `commit-message` | `docs: draw Mermaid diagrams as SVG` | 그 커밋의 메시지입니다. |
| `fail-on-error` | `false` | `true`이면 블록에 글 오류가 있을 때 작업이 실패합니다. |
| `token` | 작업의 토큰 | GitHub API에 쓰는 토큰입니다. |

`files`를 비우면 풀 리퀘스트에서는 그 풀 리퀘스트가 바꾼 Markdown 파일(`.md`, `.markdown`, `.mdx`)을 읽고, push에서는
push의 두 끝 사이에 바뀐 파일을 읽고, 그 밖의 이벤트에서는 저장소의 모든 Markdown 파일을 읽습니다.

출력은 `blocks`(읽은 Mermaid 블록 수), `errors`(글 오류가 있는 블록 수), `committed`(커밋을 push했으면 `true`)입니다.

## 권한

| 쓰임 | 작업의 권한 |
| --- | --- |
| 점검 | 체크아웃에 `contents: read`, 바뀐 파일 목록에 `pull-requests: read` |
| 댓글 | `pull-requests: write` |
| 커밋 | `contents: write`, 그리고 브랜치 체크아웃 |

## 포크에서 온 풀 리퀘스트

포크에서 온 풀 리퀘스트의 토큰은 읽기 전용입니다. 점검과 주석은 그대로 됩니다. 댓글과 커밋은 로그에 알림을 남기고
건너뛰며, 작업은 성공합니다. 작업에 댓글 권한이 없을 때도 같습니다. 커밋하는 작업은 이런 풀 리퀘스트를 기본값대로
체크아웃해야 합니다. [SVG 파일 커밋하기](#svg-파일-커밋하기)의 예시가 그렇게 합니다.

## Mermaid 블록으로 읽는 것

펜스 뒤 첫 단어가 `mermaid`인 코드 블록입니다. 백틱이든 물결표든, 길이가 얼마든, 목록 항목 안에 들여 쓴 것이든
읽습니다. Markdown 예시로 더 긴 펜스 안에 보여 준 Mermaid는 건드리지 않습니다. 인용문 안의 블록은 읽지 않습니다.
Markdown이 코드 블록으로 보여 주지 않는 것도 읽지 않습니다. HTML 주석(`<!-- … -->`) 안의 펜스, 그리고 왼쪽 끝이나
목록 항목의 글보다 네 칸 이상 들여 쓴 펜스(들여 쓴 코드)가 그렇습니다.
러너에는 Node 22 이상이 있어야 합니다. GitHub가 제공하는 러너에는 들어 있습니다.
