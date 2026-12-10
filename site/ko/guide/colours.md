---
description: 'ursula가 그린 Mermaid SVG의 색을 바꿉니다. 모든 색이 밝은 값과 어두운 값을 가진 CSS 변수입니다. 프리셋 monochrome과 blueprint도 고를 수 있습니다.'
---

# 색 바꾸기

SVG 그림은 모든 색을 CSS 변수에서 읽고 기본값도 함께 담습니다. 그래서 그림만 넣어도 제 색으로 보이고, 페이지가 변수를
정하면 그 색을 따릅니다. 변수마다 밝은 값과 어두운 값이 있고, 어두운 값은 `prefers-color-scheme: dark`에서 씁니다.

```css
:root {
  --ursula-accent: #0b6e4f;
  --ursula-start-fill: #bfe3d0;
}
```

<ColourTable />

## 프리셋 {#presets}

프리셋은 이름으로 고르는 색 변수 묶음입니다. 색만 바꿉니다. 그림의 모양, 모서리 반지름, 머리 띠, 포트 고리, 선 굵기는
그대로입니다. 프리셋을 주면 그림에 박히는 각 변수의 대체값이 프리셋의 값이 되고, CSS로 변수를 정하면 그 값이 여전히
먼저입니다.

| 프리셋 | 모습 |
| --- | --- |
| `monochrome` | 색조 없이 회색만 씁니다. 강조는 밝은 바탕에서 검정, 어두운 바탕에서 흰색입니다. |
| `blueprint` | 밝은 모드는 옅은 파랑 도면에 남색 선, 어두운 모드는 짙은 파랑 바탕에 밝은 선입니다. |

명령은 `--preset`, 라이브러리와 MCP `render` 도구는 `preset`으로 고릅니다. `svg`, `text-svg`, `html`, `png`에 적용되고
터미널 `text`는 제 색조를 그대로 둡니다. `html`과 `png`의 밝은·어두운 모드는 여전히 `--theme`이 정합니다.

```bash
ursula-diagram flow.mmd --preset blueprint > flow-blueprint.svg
```

모르는 이름을 주면 종료 코드 2와 사용법 줄이 나오고, 라이브러리는 프리셋 이름을 나열한 `UrsulaError`를 던집니다.

아래 프리셋마다 명령이 지금 그린 그림을 밝은 모드와 어두운 모드로 보이고, 그 프리셋에 해당하는 CSS 글을 붙입니다. CSS에는
프리셋이 바꾸는 색만 들어 있고, `html`과 `png`이 그림 뒤에 칠하는 바탕색 `--ursula-paper`가 함께 있습니다. 스타일 시트에
복사해 값을 고치면 나만의 프리셋이 됩니다.

### monochrome {#preset-monochrome}

<PresetDrawings name="monochrome" />

```ursula-preset monochrome
```

### blueprint {#preset-blueprint}

<PresetDrawings name="blueprint" />

```ursula-preset blueprint
```

프리셋 표는 라이브러리에 `PRESETS`로 있고, `presetCss(name)`이 위의 CSS 글로 씁니다.

```ts
import { PRESETS, presetCss } from 'ursula-diagram';

const css = presetCss('blueprint');
```

두 프리셋 모두 글자는 놓인 면과 4.5:1 이상, 선과 테두리는 3:1 이상을 밝은 모드와 어두운 모드에서 지키고, 시험이 이를
지킵니다. `monochrome`의 차트 계열 여덟은 밝기만 다르므로, 계열이 많은 차트는 범례나 라벨로 구분해야 합니다.
## 다이어그램에 적은 색

Mermaid의 스타일 줄은 상자와 선 하나하나에 색을 입힙니다. `classDef`와 `class` 또는 `:::`, `style`, 그리고 flowchart의
`linkStyle`입니다. ursula는 flowchart, swimlane, state, class, ER, requirement, use case 다이어그램에서 이 줄을 적용합니다.
block, treemap, quadrant chart, venn 다이어그램에는 [아래 표](#다른-다이어그램에서)대로 적용합니다.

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

속성 여섯 가지를 적용합니다. 나머지 속성은 읽기만 하고 그림에 넣지 않습니다.

| 속성 | 적용하는 곳 | 값 |
| --- | --- | --- |
| `fill` | 상자, subgraph, 경계의 면 | 16진수 색, 색 이름, `rgb()`, `hsl()`, `none` |
| `stroke` | 상자의 테두리, 선과 화살촉 | 위와 같습니다 |
| `color` | 상자의 글자, 선의 라벨 | 색 |
| `stroke-width` | 테두리, 선 | 픽셀 수. `4` 또는 `4px` |
| `stroke-dasharray` | 테두리, 선 | 점선의 선과 틈 길이. `5 5` |
| `font-weight` | 글자 | `bold`, `normal`, `100`부터 `900` |

다이어그램에 적은 색은 요소에 직접 적습니다. 그래서 밝은 화면과 어두운 화면에서 같은 색으로 보입니다. 적지 않은 곳은
위의 변수를 그대로 따릅니다. 불투명한 `fill`만 있고 `color`가 없는 상자에는 그 면 위에서 4.5:1 이상인 글자색을 엔진이
고릅니다. 그림의 밝은 글자색과 어두운 글자색 중 대비가 큰 쪽을 쓰고, 둘 다 거기에 못 미치는 일부 면에서는 검정이나
흰색을 씁니다. `#33336699`처럼 뒤가 비치는 `fill`은 적은 그대로 칠합니다. 이때 그림은 그 면이 무엇 위에 놓일지 알 수
없습니다. 그래서 엔진은 밝은 화면과 어두운 화면에서 상자가 놓일 수 있는 면들을 기준으로 글자색을 고릅니다. 그 면 모두에서
4.5:1에 닿는 색이 없으면 점검 결과가 알려 줍니다.
`style: line N: text on 'fill: #33336699' may be hard to read (contrast X)`.

class, 엔티티, requirement 상자의 머리 띠는 제 색을 유지합니다. 띠 위의 이름은 면이 아니라 띠 위에 놓입니다. 그래서
다이어그램에 적은 `color`가 밝은 화면과 어두운 화면의 띠 모두에서 4.5:1에 닿을 때만 그 색을 씁니다. SVG 하나가 두 화면을
함께 담고 띠는 한쪽에서 밝고 다른 쪽에서 어둡습니다. 그래서 위의 색과 프리셋에서는 두 띠 모두에 닿는 색이 없습니다. 이때
이름은 띠의 글자색을 유지하고 점검 결과가 알려 줍니다.
`style: line N: 'color' is not used on the head band (contrast X)`. [테마 변수](#theme-variables)에 `primaryColor`를
적으면 띠가 두 화면에서 한 색이 되고, 그 띠 위에서 읽히는 `color`는 그대로 씁니다.

터미널에서는 스타일을 준 상자의 이름을 굵게 그리고, `--color`를 주면 강조색으로 그립니다. 그림의 글자는 바뀌지 않습니다.

### 다른 다이어그램에서

상자와 선으로 그리지 않는 다이어그램은 색을 입힐 곳에 같은 속성 여섯 가지를 적용합니다.

| 다이어그램 | 스타일이 색을 입히는 곳 |
| --- | --- |
| block | `style`, `classDef`, `class`가 블록 하나나 블록 묶음에 색을 입힙니다 |
| treemap | `classDef`와 `:::`가 타일에 색을 입힙니다. 묶음에 준 class는 그 아래 타일에 적용합니다 |
| quadrant chart | 점이나 점의 class에 적은 `color`, `stroke-color`, `stroke-width`가 점에 적용됩니다 |
| venn | `style`이 집합의 원에 색을 입힙니다. 겹친 영역(`style A,B`)과 text는 글자의 `color`와 `font-weight`만 받습니다 |
| mindmap, tree view | class를 정의할 방법이 없습니다. tree view의 `:::highlight`는 그리고, 그 밖의 class는 점검 결과에 적습니다 |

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

venn 집합의 원은 겹친 영역이 보이도록 옅게 그립니다. `fill`을 적으면 그 색을 같은 옅기로 칠합니다.

점검 결과는 그림에 넣지 않은 스타일을 줄 번호와 함께 알려 줍니다. 아래 글은 적용하지 않는 `opacity`를 적었습니다.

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

## 테마 변수 {#theme-variables}

Mermaid 다이어그램은 그림 전체의 색을 `themeVariables`에 적을 수 있습니다. front matter의 `config`나 `%%{init: …}%%`
줄에 적고, 둘이 같은 변수를 적으면 `%%{init}%%` 줄이 이깁니다. ursula는 제 색과 뜻이 같은 변수만 받습니다.

| Mermaid 변수 | 그림의 색 | 색을 입히는 곳 |
| --- | --- | --- |
| `primaryColor` | `--ursula-surface` | 상자의 면 |
| `primaryTextColor` | `--ursula-fg` | 이름과 본문 |
| `textColor` | `--ursula-fg` | 위와 같습니다. `primaryTextColor`를 적지 않았을 때만 씁니다 |
| `primaryBorderColor` | `--ursula-border` | 상자의 테두리 |
| `lineColor` | `--ursula-line` | 상자를 잇는 선과 화살촉 |
| `background` | `--ursula-bg` | 상자와 선으로 그리는 다이어그램의 바탕 |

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

값은 스타일 줄과 같은 색입니다. 16진수 색, 색 이름, `rgb()`, `hsl()`을 받습니다. 색은 그림 자체에 적습니다. 그래서 테마
변수를 적은 다이어그램은 그 색이 밝은 화면과 어두운 화면에서 같게 보이고, [프리셋](#presets)과 페이지 CSS에 적은 변수보다
우선합니다. `svg`, `html`, `png`에 적용하고 터미널 그림은 바뀌지 않습니다.

`primaryColor`를 적으면 모든 상자의 면이 고정됩니다. 그러면 그 위와 옆에 놓이는 색도 화면 모드를 따를 수 없습니다.
ursula는 다이어그램이 따로 적지 않은 나머지를 거기에 맞춰 고정합니다.

- 글자는 `primaryTextColor`를 쓰고, 없으면 밝은 글자색과 어두운 글자색 중 그 면 위에서 읽히는 쪽(4.5:1 이상)을 씁니다.
- 바탕, 선, 테두리, 둘째 줄 글자는 그 글자색이 속한 화면의 값을 씁니다. 어두운 글자면 밝은 화면의 값, 밝은 글자면 어두운
  화면의 값입니다.
- 머리 띠와 라벨 칩은 글자가 여전히 읽히는 범위에서 면과 한 단계 다른 색이 되고, 경계의 면은 바탕과 같은 화면의 값을
  씁니다.

뒤가 비치는 `primaryColor`는 적용하지 않고 점검 결과가 알려 줍니다. 다른 변수는 그대로 적용합니다.

나머지 변수는 읽기만 하고 적용하지 않으며, 점검 결과가 줄 번호와 함께 알려 줍니다. `git0`, `cScale0`,
`pieOuterStrokeWidth`, `xyChart.plotColorPalette`처럼 다이어그램 종류 하나에만 쓰는 변수와 `fontFamily`가 여기에 듭니다.
그림은 제 글꼴로 크기를 재기 때문입니다. radar chart는 `cScale0`부터 이어지는 변수와 `radar.curveOpacity`를 front matter와
`%%{init: …}%%` 줄에서 직접 읽고, 색이 아닌 `cScale` 값은 점검 결과가 알려 줍니다.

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
