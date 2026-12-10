---
description: '터미널에서 Mermaid 그리기: ursula --format text는 상자 그리기 글자로 --width에 맞춰 다이어그램을 그리고, 차트는 표나 목록으로 보여 줍니다.'
---

# 터미널에서

`--format text`는 상자 그리기 글자로 그리고, `--width`에 맞춰 그림을 배치합니다. [첫 화면](/ko/)의 주문 flowchart는
`--width 80`에서 왼쪽에서 오른쪽으로 놓이고, `--width 40`에서는 같은 글이 위에서 아래로 쌓입니다. 그림을 잘라 내지는
않습니다. 아래는 [예제](/ko/examples/) 페이지의 sequence·Gantt·mindmap을 영문 라벨로 바꿔 쓴 글을
`ursula-diagram <파일> --format text --width 80`으로 그린 결과입니다.

```ursula-output input=gallery:sequence --format text --width 80
```

```ursula-output input=gallery:gantt --format text --width 80
```

```ursula-output input=gallery:mindmap --format text --width 80
```

몇몇 유형(pie, quadrant, radar, sankey, XY chart, timeline, user journey, railroad, Venn, Cynefin, Wardley)은
터미널에서 표나 목록으로 나옵니다. 터미널에서는 그림보다 표나 목록이 더 정확하기 때문입니다.

```ursula-input gallery:pie
```

```ursula-output input=gallery:pie --format text --width 80
```

## 오류, 점검, 종료 코드

오류 메시지는 줄과 열을 가리키고, 가능하면 의도했을 낱말과 바르게 쓴 예시 한 줄을 붙입니다. 아래 글은 첫 줄의 머리글을
잘못 썼고, 둘째 줄에는 Mermaid가 읽지 않는 flowchart 화살표를 썼습니다.

```ursula-output exit=1 --format text
flowchrt LR
  A -> B
```

`--fix`는 고칠 방법이 하나뿐인 오류를 고쳐서 그리고, 고친 곳을 하나씩 표준 오류에 알립니다. 같은 고침을 원래 글에도
적용합니다. 고친 글 전체가 필요하면 `--format fixed`로 받습니다.

```ursula-output --fix --format text
flowchrt LR
  A -> B
```

그림이 `--width`에 들어가지 않으면 명령은 그림을 내지 않고 종료 코드 3으로 끝나며, 들어가는 폭을 알려 줍니다. 아래는 첫
화면의 flowchart를 `--width 20`으로 그린 결과입니다.

```ursula-output exit=3 input=home --format text --width 20
```

그리는 형식에 `--check`를 더하면 엔진의 점검 결과가 표준 오류로 함께 나오고, `--format check`는 점검 결과만 냅니다. 점검
결과에는 개수, 교차하는 선과 그 선을 적은 줄 번호, 때로 질문이 들어 있습니다. `text`와 `text-svg`에
더하면 그 폭으로 그린 터미널 그림 자체를 세고, 다른 형식에 더하거나 `--format check`로 부르면 svg 배치를 셉니다. 터미널 그림은
선을 자기 격자에 따로 그리므로 두 결과가 다를 수 있습니다. 아래는 첫 화면 flowchart의 점검 결과입니다.

```ursula-output input=home --format check
```

`ursula-diagram syntax`는 유형 목록을, `ursula-diagram syntax <유형>`은 작은 예시와 규칙을 보여 줍니다.

종료 코드는 0(그림을 그림), 1(글의 오류), 2(옵션 오류), 3(폭 부족), 4(엔진 안의 오류)입니다. [`update`](/ko/guide/quick-start#업데이트)는 새 버전이 나와 있으면 1, npm 레지스트리에 닿지 못하면 5로 끝납니다. 모든 옵션은
[출력 형식](/ko/guide/output-formats#options) 페이지에 있습니다.

# 줄이 맞지 않을 때

글자 그림은 모든 글자가 엔진이 센 폭대로 그려질 때만 줄이 맞습니다. 엔진은 선과 화살촉을 한 칸으로, 한글·한자·가나와
이모지를 두 칸으로 셉니다. ⚠, ❤처럼 기본이 글자 모양인 이모지는 한 칸으로 세고, 글에서 그림 모양으로 적었을 때(뒤에 U+FE0F가 붙을 때) 두 칸으로 셉니다. 국기와 여러 글자를 이어 만든 이모지는 두 칸입니다. 실제 터미널은 이렇게 그립니다. 채팅 창, 웹 페이지, 문서의 코드 블록은 그렇지 않은 경우가 많아 상자가
어긋납니다. 예를 들어 맥의 크롬에서 GitHub 코드 블록은 한글 한 글자를 영문 1.44칸 폭으로 그립니다(직접 잰 값이며 운영체제와 글꼴에 따라 다릅니다). 그래서 README의 글자 그림은
영문으로만 적었습니다.

이럴 때는 두 가지 방법을 씁니다.

- **`--format text-svg`** 는 같은 글자 그림을 SVG 한 장으로 그립니다. 선을 도형으로 그리고 모든 낱말을 칸 자리에 고정하므로,
  어떤 글꼴로 보여도 줄이 어긋나지 않습니다. 아래는 한글 라벨이 든 그림입니다.

  <img src="/assets/ko-hero-text.svg" alt="한글 라벨이 든 글자 그림을 SVG로 그린 것" width="608">

- **`--charset ascii`** 는 ASCII 글자만으로 그립니다. 상자 선 글자를 두 칸으로 그리는 터미널에서 씁니다.

  ```ursula-output input=home --format text --width 80 --charset ascii
  ```

<details>
<summary><code>--charset ascii</code>가 바꾸는 글자</summary>

| | `unicode`(기본) | `ascii` |
| --- | --- | --- |
| 선, 굵은 선, 점선 | `─ │` `━ ┃` `┄ ┆` | `- \|` `= #` `. :` |
| 상자·선의 모서리, 갈림, 교차 | `╭ ┌ ├ ┼` | `+` |
| git 가지·kanban 카드·block 모양의 둥근 꺾임 | `╭ ╮ ╰ ╯` | `/ \ \ /` |
| 화살촉, 속 빈 화살촉 | `▶ ◀ ▼ ▲`, `──▷` | `> < v ^`, `--\|>` |
| 채운·빈 마름모, 점, 막대 | `◆ ◇` `● ◉` `█` | `@ o` `* @` `#` |
| 잘린 글 | `…` | `~` |

그림 안의 글은 적은 그대로 둡니다. 다만 엔진은 위 표의 글자가 글 안에 있어도 바꾸고, 일부 터미널이 두 칸으로 그리는
기호 몇 개(`·` `×` `—` `∩` `⊕`)도 바꿉니다.

</details>

