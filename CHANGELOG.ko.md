# 변경 내역

`ursula-diagram` 패키지가 버전마다 무엇이 바뀌었는지 적습니다. 명령, 라이브러리, 에이전트 스킬, MCP 서버가 대상입니다.
문서 사이트는 병합할 때마다 바뀌므로 여기에 적지 않습니다. 형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를,
버전은 [유의적 버전](https://semver.org/lang/ko/)을 따릅니다. 앞으로 할 일은 [로드맵](https://yjun1806.github.io/ursula-diagram/ko/roadmap)에 있습니다.

## Unreleased

## 0.2.5 (2026-12-11)

### Added

- GitHub Action(`uses: yjun1806/ursula-diagram@v0`)이 풀 리퀘스트가 바꾼 Markdown 파일의 Mermaid 블록을 그립니다. 글 오류를 파일과 줄에 표시하고, 풀 리퀘스트 댓글 하나에 터미널 그림을 싣고, 블록마다 SVG 파일 하나를 커밋할 수 있습니다. [#90](https://github.com/yjun1806/ursula-diagram/pull/90)
- 문서 빌드 플러그인이 패키지에 들어갑니다. `ursula-diagram/markdown-it`(VitePress)과 `ursula-diagram/remark`(Docusaurus, Astro, Next.js MDX)가 사이트의 `mermaid` 코드 블록을 빌드할 때 인라인 SVG로 그립니다. 그리지 못한 블록은 파일, 줄, 오류를 담은 경고를 출력하고 코드 블록으로 남으며, `onError: 'throw'`를 주면 빌드를 멈춥니다. 옵션은 `lang`, `className`, `onError`, `maxWidth`, `legend`입니다. [#92](https://github.com/yjun1806/ursula-diagram/pull/92)
- 색 프리셋 `monochrome`(회색만)과 `blueprint`(파란 바탕에 밝은 선)를 더합니다. 둘 다 밝은 값과 어두운 값을 갖습니다. 명령은 `--preset <이름>`, 라이브러리는 `render`, `renderHtml`, `renderPng`, `renderTextSvg`의 `preset`, MCP `render` 도구는 `preset`으로 고릅니다. 프리셋은 색만 바꾸고 `svg`, `text-svg`, `html`, `png`에 적용되며 터미널 글자 그림은 그대로입니다. 라이브러리는 표를 `PRESETS`로 내보내고, `presetCss(name)`이 프리셋 하나를 복사해 고칠 CSS 글로 씁니다. [#93](https://github.com/yjun1806/ursula-diagram/pull/93)
- Mermaid의 스타일 줄을 flowchart, swimlane, state, class, ER, requirement, use case 다이어그램에서 그립니다. `classDef`, `class`, `:::`, `style`, 그리고 flowchart의 `linkStyle`이 `fill`, `stroke`, `color`, `stroke-width`, `stroke-dasharray`, `font-weight`를 SVG에 적용하고, 밝은 화면과 어두운 화면에서 같은 색으로 보입니다. 면을 칠하고 글자색을 적지 않은 상자에는 그 면 위에서 읽히는 글자색(대비 4.5:1 이상)을 고릅니다. 터미널에서는 스타일을 준 상자의 이름을 굵게 그리고 `--color`를 주면 강조색으로 그립니다(새 조각 톤 `accent-bold`). 그림의 글자는 바뀌지 않습니다. `--format check`와 `--check`는 그림에 넣지 않은 스타일을 `style: line 3: 'opacity' is not applied`처럼 줄 번호와 함께 알려 줍니다. 지금까지는 이 줄들을 읽기만 하고 무시했습니다. [#97](https://github.com/yjun1806/ursula-diagram/pull/97)
- Mermaid의 스타일 줄을 block, treemap, quadrant chart, venn 다이어그램에서도 그립니다. 블록과 블록 묶음은 `style`, `classDef`, `class`를 받습니다. treemap 타일은 `:::` class를 받고, 묶음에 준 class는 그 아래 타일에 적용합니다. quadrant 점은 `color`, `stroke-color`, `stroke-width`를 적은 값 그대로 받습니다(지금까지는 팔레트에서 가장 가까운 색을 썼고 테두리는 넣지 않았습니다). venn 집합은 `style`을 원에 받고, 겹친 영역과 text는 글자에 받습니다. mindmap과 tree view는 class를 정의할 수 없어서 그리지 않는 class를 점검 결과가 하나씩 알려 줍니다. 이 다이어그램들에서 넣지 않은 스타일도 점검 결과에 나옵니다. [#100](https://github.com/yjun1806/ursula-diagram/pull/100)
- Mermaid의 `themeVariables`(front matter의 `config`나 `%%{init}%%` 줄)가 그림 전체에 색을 입힙니다. `primaryColor`, `primaryTextColor`(또는 `textColor`), `primaryBorderColor`, `lineColor`, `background`가 `svg`, `html`, `png`에서 그림의 해당 색을 정하고, 밝은 화면과 어두운 화면에서 같게 보이며 프리셋보다 우선합니다. 글자색 없이 `primaryColor`만 적으면 그 면 위에서 읽히는 글자색(4.5:1 이상)을 고르고 바탕, 선, 띠를 거기에 맞춰 고정합니다. 나머지 변수는 점검 결과가 `style: line 5: theme variable 'git0' is not applied`처럼 줄 번호와 함께 알려 줍니다. [#101](https://github.com/yjun1806/ursula-diagram/pull/101)

### Changed

- `--format text`나 `text-svg`에 `--check`를 더하면 그 폭으로 그린 터미널 그림 자체의 교차와 꺾임을 셉니다. SVG 배치를 읽었다는 덧말은 없어졌습니다. `--format check`와 다른 형식에 더한 `--check`는 지금처럼 SVG 배치를 셉니다. MCP `render` 도구의 `check`도 같습니다. [#94](https://github.com/yjun1806/ursula-diagram/pull/94)
- 터미널 그림의 상자가 가장 넓은 상자의 폭이 아니라 각자의 글자에 맞는 폭으로 그려지고, 그래서 비는 열을 좁힙니다. 긴 라벨 하나 때문에 모든 상자가 넓어지지 않습니다. 상자를 좁히면 선이 끊기거나 교차가 늘거나 그 밖의 깨짐이 하나라도 늘어나는 그림은 전과 같이 그립니다. 칸이 나뉜 상자, 상자 옆에 붙은 노트, 그룹이 중첩된 그림은 폭을 그대로 둡니다. 그림이 `--width`에 들어가는지는 여전히 모든 상자를 가장 넓은 상자의 폭으로 그려 가늠합니다. 그래서 두 폭 사이의 `--width`에서는 제 폭 상자로 그리면 들어가는 그림도 거절하거나 접어 그릴 수 있습니다. [#96](https://github.com/yjun1806/ursula-diagram/pull/96)
- `--fix`가 카드 아래 줄에 들여 써서 따로 적은 kanban 메타데이터(`@{ … }`)를 그 카드 끝으로 옮깁니다. 그런 줄이 여럿이면 한 번에 모두 고치고, 이 실수의 오류 문구도 무엇이 틀렸는지 알려 줍니다. [#95](https://github.com/yjun1806/ursula-diagram/pull/95)

### Fixed

- 문서 빌드 플러그인(`ursula-diagram/markdown-it`, `ursula-diagram/remark`)이 한 페이지의 여러 그림을 서로 떼어 놓습니다. 그림마다 스타일시트는 그 그림 안에서만 적용되고 id도 그 그림의 것입니다. 지금까지는 뒤에 온 그림의 규칙이 종류가 다른 앞 그림의 모양을 바꿨고, 화살촉과 자르기 영역은 페이지의 첫 그림 것을 가리켰습니다. [#104](https://github.com/yjun1806/ursula-diagram/pull/104)
- class 그림이 `class Registry~K, V~`처럼 타입 목록에 빈칸이 있는 제네릭 class를 읽습니다. [#95](https://github.com/yjun1806/ursula-diagram/pull/95)
- 터미널 그림이 이모지를 두 칸으로 셉니다. 라벨에 이모지가 든 상자의 오른쪽 테두리가 어긋나지 않습니다. ⚠, ❤처럼 기본이 글자 모양인 이모지는 한 칸으로 세고 뒤에 U+FE0F가 붙으면 두 칸으로 셉니다. 국기, U+FE0F를 넣어 쓴 키캡(1️⃣), 여러 글자를 이어 만든 이모지는 두 칸이며 중간에서 자르지 않습니다. [#89](https://github.com/yjun1806/ursula-diagram/pull/89)
- 터미널 그림이 세로선과 그 선이 지나가는 상자 사이, 두 세로선 사이, 상자 한 변에 닿는 두 화살촉 사이에 빈칸 하나를 둡니다. 지금까지 `╯│`, `││`, `▲▲`로 붙여 그리던 자리입니다. 둘 사이에 빈 열을 넣거나, 선을 상자의 변을 따라 한 칸 옮깁니다. 선이 닿지 않는 상자의 위아래 테두리를 따라 달리면 그 사이에 빈 행을 넣습니다. 80칸의 C4 예제와 use case 예제에는 이런 자리가 남지 않습니다. 고치면 선이 끊기거나 교차가 늘거나 다른 깨짐이 하나라도 늘어나는 그림은 전과 같이 그립니다. [#99](https://github.com/yjun1806/ursula-diagram/pull/99)
- 터미널 그림에서 붙은 선을 떼는 일(바로 위의 빈칸) 때문에 큰 그림이 몇 배씩 느려지지 않습니다. 상자 마흔 개짜리 flowchart를 200칸으로 그릴 때 24초 걸리던 것이 3초 걸립니다. 떼어 보는 시도를 정해진 칸 수 안에서만 하므로, 상자가 마흔 개쯤 되는 그림부터는 앞쪽 몇 쌍만 떼고 나머지는 붙은 채로 둡니다. 옆으로 옮긴 선이 같은 상자의 다른 선과 합쳐지지 않습니다. 지금까지는 한 상자에서 나가는 선 셋이 갈라지는 선 하나(`┤`)로 그려지는 경우가 있었습니다. 선을 떼려고 연 열이 범례의 간격을 넓히지 않습니다. [#107](https://github.com/yjun1806/ursula-diagram/pull/107)
- 스타일을 준 class, 엔티티, requirement 상자에서 머리 띠 위의 이름은 다이어그램에 적은 `color`가 밝은 화면과 어두운 화면의 띠 모두에서 4.5:1에 닿을 때만 그 색을 쓰고, 아니면 띠의 글자색을 유지합니다. 밝은 띠 위의 흰 글자는 읽을 수 없었습니다. 닫지 않은 큰따옴표가 있는 스타일 줄은 그 줄에서 끝나고, 아래 줄을 값으로 삼키지 않습니다. [#100](https://github.com/yjun1806/ursula-diagram/pull/100)
- GitHub Action의 결함 여섯 가지를 고칩니다. 파일 이름이나 브랜치 이름으로 작업 로그에 워크플로 명령을 써넣을 수 없습니다. 다른 사람이 Action의 숨은 표식을 넣어 올린 댓글은 건드리지 않고, Action이 자기 댓글을 만들어 그 댓글을 고칩니다. HTML 주석 안의 펜스와 들여 쓴 코드로 보이는 펜스는 Mermaid 블록으로 읽지 않습니다. SVG 경로가 같아지는 두 Markdown 파일(`docs/a.md`와 `docs/a.mdx`)이 서로의 파일을 덮어쓰지 않고, 둘째 파일의 블록에는 경고를 붙입니다. 이름에 `#`나 `?`가 든 파일의 링크가 그 파일로 갑니다. 문서의 커밋 워크플로 예시가 포크에서 온 풀 리퀘스트에서 체크아웃 단계에 실패하지 않습니다. [#103](https://github.com/yjun1806/ursula-diagram/pull/103)
- `--fix`는 제 줄에 따로 적은 kanban 메타데이터를 윗줄이 카드이고 메타데이터가 그 카드보다 깊게 들여 쓰였을 때만 옮깁니다. 열로는 옮기지 않습니다. 열에 붙은 메타데이터는 오류 없이 그림에서 빠졌습니다. 카드와 같은 깊이로 적혀 다음 카드의 것일 수도 있는 메타데이터를 윗카드에 붙이지도 않습니다. 이런 글은 줄 번호가 있는 오류를 그대로 받습니다. [#105](https://github.com/yjun1806/ursula-diagram/pull/105)
- 스타일 줄과 테마 변수의 색은 브라우저가 받는 표기만 읽습니다. `rgb(0%, 0, 0)`, `rgb(1 2 3, 0.5)`, `rgba(0,0,0 / 50%)`, `rgb(0,0,1.)`은 더 적용하지 않고, `hsl(120 100 25)`, `rgb(1e2 0 0)`, `turn`·`rad`·`grad` 단위의 색상은 읽습니다. 모든 색은 SVG에 원문 글자가 아니라 `#rrggbb`나 `#rrggbbaa`로 적습니다. 그래서 스타일을 준 그림의 SVG는 표기만 달라집니다. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- 뒤가 비치는 `fill` 위의 글자색은 밝은 화면과 어두운 화면에서 상자가 놓일 수 있는 모든 면을 기준으로 고르고, 쓰는 프리셋과 테마 변수도 반영합니다. 4.5:1에 닿는 색이 없으면 점검 결과가 `text on 'fill: …' may be hard to read (contrast X)`로 알려 줍니다. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- 테마 변수 `primaryColor`가 경계의 면과 라벨 칩도 고정합니다. 어두운 면에서 C4 경계의 이름이 사라지던 일이 없어집니다. 불투명하지 않은 `primaryColor`는 적용하지 않고 점검 결과가 알려 줍니다. 전에는 모든 테마 변수가 말없이 빠졌습니다. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- 앞줄에 같은 키가 있어도 점검 결과가 테마 변수를 적은 줄을 바르게 알려 줍니다. class, 엔티티, requirement 상자의 머리 띠 이름이 띠의 글자색을 유지하면 `'color' is not used on the head band (contrast X)`로 알려 줍니다. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- HTML 페이지의 `SVG`, `PNG` 저장 버튼이 다이어그램 테마 변수의 색을 유지합니다. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- 스타일 줄의 따옴표를 닫지 않은 use case 다이어그램도 그리고, 점검 결과가 그 값을 알려 줍니다. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- radar chart가 `cScale0`부터 이어지는 변수를 `%%{init}%%` 줄에서도, 어떤 색 표기로도 읽습니다. 색이 아닌 값은 점검 결과가 알려 줍니다. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)
- `linkStyle default`는 두 줄의 순서와 상관없이 번호를 준 선의 스타일 아래에 놓이고, 같은 선에 뒤에 적은 `linkStyle`은 앞의 것을 대신합니다. Mermaid와 같습니다. [#106](https://github.com/yjun1806/ursula-diagram/pull/106)

## 0.2.4 (2026-11-27)

### Fixed

- 에이전트 스킬이 `node …/scripts/ursula.mjs` 명령을 셸 변수에 담지 말고 매번 전부 적으라고 알립니다. zsh는 변수를 단어로 나누지 않아 첫 그림이 실패하던 일이 없어집니다. [#84](https://github.com/yjun1806/ursula-diagram/pull/84)
- 다이어그램 글의 단어가 라틴 문자보다 한글로 더 많이 쓰였으면 범례가 Flow, Pending, Call, Reply 대신 한국어(흐름, 요청, 대기, 호출, 응답, 비동기, 실패)로 적힙니다. `legend` 옵션으로 준 이름은 그대로 우선합니다. [#85](https://github.com/yjun1806/ursula-diagram/pull/85)
- 그림을 고른 뒤 상자의 빈 면으로 다시 그리는 선이 지나가는 상자와 6px이 아니라 24px 떨어집니다. 상태 전이 선이 상관없는 상태 상자 옆을 바짝 붙어 지나가지 않고, 라벨이 선이 지나가는 상자에 붙어 서지 않습니다. [#86](https://github.com/yjun1806/ursula-diagram/pull/86)
- 픽셀로 그린 flowchart에서 나중에 적은 더 긴 흐름이 먼저 적은 흐름으로 이어질 때, 글이 시작하는 흐름을 아래로 밀지 않고 첫 줄에 둡니다. [#87](https://github.com/yjun1806/ursula-diagram/pull/87)

## 0.2.3 (2026-11-26)

### Added

- `ursula-diagram update`가 npm에 새 버전이 있는지 묻고, 이 설치(npm·pnpm·bun 전역, 프로젝트, npx, 에이전트 스킬)를 업데이트하는 명령을 출력합니다. `--yes`를 붙이면 전역 설치일 때 그 명령을 실행합니다. 네트워크를 쓰는 명령은 이것 하나이고, npm에 닿지 못하면 새 코드 5로 끝납니다. [#78](https://github.com/yjun1806/ursula-diagram/pull/78)
- 패키지가 명령을 짧은 이름 `ud`로도 설치합니다. [#78](https://github.com/yjun1806/ursula-diagram/pull/78)

### Changed

- 모르는 옵션을 주면 `error: unknown option --x`를 출력하고, 가까운 옵션이 있으면 `did you mean`으로 알려 줍니다. `--engine`, `--no-questions`, `--no-elbows`는 0.2.2에서 지워졌다는 것과 그 까닭을 알려 줍니다. [#78](https://github.com/yjun1806/ursula-diagram/pull/78)

## 0.2.2 (2026-11-26)

### Changed

- class diagram의 json이 svg처럼 `maxWidth`, `composition`, `quality`를 받고, requirement diagram의 json이 `quality`를 받습니다. 그래서 `--check`가 그려진 배치를 설명합니다. [#72](https://github.com/yjun1806/ursula-diagram/pull/72)
- 모든 다이어그램 종류의 SVG와 그것을 감싼 HTML 페이지가 시스템 글꼴 목록(`-apple-system, BlinkMacSystemFont, 'Segoe UI', …`)을 씁니다. pie, gantt, sequence 등 차트 쪽 종류는 IBM Plex Sans KR을 먼저 썼습니다. [#73](https://github.com/yjun1806/ursula-diagram/pull/73)

### Removed

- 둘째 flowchart 배치 엔진을 지웠습니다. `--engine` 옵션, 라이브러리의 `engine` 옵션(`LayoutOptions`, `RenderOptions`, `TextOptions`, `renderText`, `renderTextSpans`, `renderTextSvg`), 그 엔진만 읽던 `LayoutOptions`의 `laneAxis` 옵션이 없어졌습니다. 그림은 하나도 바뀌지 않습니다. [#70](https://github.com/yjun1806/ursula-diagram/pull/70)
- `--no-questions`와 `--no-elbows` 옵션, 라이브러리의 `questions`와 `elbows` 옵션(`RenderOptions`, `TextOptions`, `LayoutOptions`, renderText 계열)을 지웠습니다. [#72](https://github.com/yjun1806/ursula-diagram/pull/72)

### Fixed

- block의 터미널 그림에서 넓은 글자(한글 등)가 든 라벨 둘이 겹쳐도 줄이 밀리지 않습니다. 넓은 글자의 반쪽 위에 글자를 쓰면 남은 반쪽을 지웁니다. [#74](https://github.com/yjun1806/ursula-diagram/pull/74)

## 0.2.1 (2026-11-26)

### Fixed

- `--version`과 `-v`가 버전을 출력합니다. [#61](https://github.com/yjun1806/ursula-diagram/pull/61)

## 0.2.0 (2026-11-26)

### Added

- `--format png`로 PNG를 저장합니다. 렌더러 `@resvg/resvg-js`는 선택 설치라서 기본 설치의 실행 의존성은 0개로 남습니다. [#46](https://github.com/yjun1806/ursula-diagram/pull/46)
- `ursula-diagram mcp`는 `render`, `check`, `syntax` 도구를 가진 MCP 서버입니다. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- `ursula-diagram syntax [type]`이 다이어그램 종류의 짧은 예제와 규칙을 출력합니다. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- `--check`는 어떤 그림 형식과도 함께 쓸 수 있고 점검 결과를 stderr에 출력합니다. `--format check`는 교차하는 선을 원문 줄 번호와 함께 알려 줍니다. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- 종료 코드를 정했습니다. 0은 그림, 1은 글 오류, 2는 사용법 오류, 3은 폭 부족, 4는 엔진 실패입니다. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- `--fix`와 `--format fixed`가 틀린 헤더·키워드와 flowchart의 `->`를 고칩니다. 라이브러리에는 `fixSource`가 생겼습니다. [#13](https://github.com/yjun1806/ursula-diagram/pull/13)
- `--color`가 flowchart, class, state, ER, requirement, C4, use case, architecture의 터미널 그림에도 색을 입힙니다. [#44](https://github.com/yjun1806/ursula-diagram/pull/44), [#52](https://github.com/yjun1806/ursula-diagram/pull/52)

### Changed

- 오류가 원문 줄과 열 위치의 `^`, `did you mean`, 힌트, 예제를 함께 보여 줍니다. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- `--width`를 준 `text`와 `text-svg`는 폭을 넘겨 출력하지 않습니다. 종료 코드 3과 함께 들어가는 폭을 알려 줍니다. [#5](https://github.com/yjun1806/ursula-diagram/pull/5)
- 터미널 상자의 모서리가 둥글고, 나란한 화살촉이 떨어져 그려집니다. [#19](https://github.com/yjun1806/ursula-diagram/pull/19)
- 터미널 그림이 빨라져서 둥근 상자로 늘어난 시간을 대부분 되찾았습니다. [#39](https://github.com/yjun1806/ursula-diagram/pull/39), [#41](https://github.com/yjun1806/ursula-diagram/pull/41), [#43](https://github.com/yjun1806/ursula-diagram/pull/43), [#45](https://github.com/yjun1806/ursula-diagram/pull/45), [#48](https://github.com/yjun1806/ursula-diagram/pull/48), [#50](https://github.com/yjun1806/ursula-diagram/pull/50)
- C4의 태그와 경계가 매크로 이름 대신 말로 나옵니다(`Database · external`, `System boundary`). [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- 왼쪽에서 오른쪽으로 놓은 ER 그림이 너무 넓으면, 아래로 놓는 쪽이 더 좁을 때 아래로 놓습니다. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- 에이전트 스킬 안내가 17% 짧아졌고, 종료 코드 0으로 그린 그림은 다시 확인하지 않아도 된다고 알려 줍니다. [#49](https://github.com/yjun1806/ursula-diagram/pull/49)
- PNG는 필요한 글꼴 파일만 읽고, 글꼴이 없으면 명령이 경고합니다. [#58](https://github.com/yjun1806/ursula-diagram/pull/58)

### Fixed

- 작업이 없는 Gantt 차트를 빈 틀로 그려서, Mermaid 문서의 예제 531개를 모두 그립니다. [#4](https://github.com/yjun1806/ursula-diagram/pull/4)
- `A:::hot-->B`를 읽습니다. 전에는 `:::`가 화살표 앞의 하이픈까지 이름으로 가져갔습니다. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- 굵은 링크(`==>`)가 SVG에서 굵게 그려집니다. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- 터미널 그림에서 나란히 선 subgraph 열 사이에 점선을 그어 나눕니다. [#44](https://github.com/yjun1806/ursula-diagram/pull/44)
- 점검 결과가 sequence 다이어그램의 노트를 `note: [object Object]`로 출력하지 않습니다. [#54](https://github.com/yjun1806/ursula-diagram/pull/54)

## 0.1.1 (2026-11-25)

### Added

- 명령이 `ursula-diagram`이라는 이름으로도 설치되어 `npx ursula-diagram`이 동작합니다.

### Changed

- CI에서 npm provenance와 함께 배포합니다. 패키지 정보에 저장소와 이슈 주소가 들어갑니다.

## 0.1.0 (2026-11-25)

### Added

- Mermaid 다이어그램 35종을 인라인 SVG와 터미널 글자 그림으로 그립니다. 브라우저도, 실행 의존성도 필요 없습니다.
- 터미널 그림을 ASCII만으로(`--charset ascii`) 그리거나, 칸을 유지한 SVG로(`--format text-svg`) 그립니다.
- 에이전트 스킬(`skills/ursula`)이 명령을 파일 하나로 담고 있습니다.
