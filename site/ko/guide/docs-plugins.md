---
description: '문서 사이트의 Mermaid 코드 블록을 빌드할 때 인라인 SVG로 그립니다. VitePress용 markdown-it 플러그인과 Docusaurus, Astro, Next.js MDX용 remark 플러그인입니다.'
---

# 문서 빌드 플러그인

플러그인 둘이 문서 사이트의 ```` ```mermaid ```` 블록을 사이트를 빌드할 때 인라인 SVG로 그립니다. markdown-it으로
만드는 사이트(VitePress)는 `ursula-diagram/markdown-it`을, remark로 만드는 사이트(Docusaurus, Astro, Next.js MDX)는
`ursula-diagram/remark`를 씁니다. 빌드는 브라우저를 띄우지 않고 페이지는 스크립트를 불러오지 않습니다. 둘 다
`ursula-diagram` 패키지에 들어 있어서 따로 설치할 것이 없습니다.

```bash
npm install ursula-diagram
```

페이지에 이런 블록을 쓰면

```mermaid
flowchart LR
  Write[Write Markdown] --> Build{Build the site}
  Build -->|drawn| Page[Page with inline SVG]
  Build -->|error| Warn[Warning, block stays code]
```

빌드한 페이지에서는 `<div class="ursula-diagram">` 안의 그림이 됩니다. 아래 그림은 이 사이트를 빌드할 때 플러그인이
그렸습니다.

```drawing
flowchart LR
  Write[Write Markdown] --> Build{Build the site}
  Build -->|drawn| Page[Page with inline SVG]
  Build -->|error| Warn[Warning, block stays code]
```

한 페이지에 그림을 몇 개든 넣을 수 있습니다. 플러그인이 그림마다 스타일시트와 id를 그 그림 안으로 한정하므로, 한 페이지의
여러 그림이 서로 영향을 주지 않습니다.

## VitePress

```js [.vitepress/config.mjs]
import { defineConfig } from 'vitepress';
import markdownItUrsula from 'ursula-diagram/markdown-it';

export default defineConfig({
  markdown: { config: (md) => md.use(markdownItUrsula) },
});
```

옵션은 플러그인 뒤에 줍니다. `md.use(markdownItUrsula, { maxWidth: 720 })`처럼 씁니다. VitePress의 페이지는 Vue
컴포넌트가 되는데, Vue 템플릿은 SVG의 `<style>` 요소를 버립니다. 플러그인이 그런 페이지인지 알아보고 SVG를 `v-html`로
넘기므로 따로 설정할 것이 없습니다. 다른 markdown-it 사이트도 `md.use`로 똑같이 씁니다.

## Docusaurus

```js [docusaurus.config.js]
import remarkUrsula from 'ursula-diagram/remark';

export default {
  presets: [['classic', { docs: { remarkPlugins: [remarkUrsula] } }]],
};
```

`blog`와 `pages`도 같은 `remarkPlugins` 키를 받습니다. 옵션은 플러그인 옆에 줍니다.
`remarkPlugins: [[remarkUrsula, { maxWidth: 720 }]]`처럼 씁니다. 그림은 HTML 문자열이 아니라 요소 트리여서 `.md`
페이지와 `.mdx` 페이지에서 똑같이 동작합니다.

## Astro

Astro는 remark 플러그인을 unified 처리기에서 돌리고, 그 처리기는 따로 설치하는 패키지입니다.

```bash
npm install @astrojs/markdown-remark
```

```js [astro.config.mjs]
import { unified } from '@astrojs/markdown-remark';
import { defineConfig } from 'astro/config';
import remarkUrsula from 'ursula-diagram/remark';

export default defineConfig({
  markdown: { processor: unified({ remarkPlugins: [remarkUrsula] }) },
});
```

플러그인을 아직 `markdown.remarkPlugins`에 적는 Astro 프로젝트는 그 목록에 `remarkUrsula`를 넣습니다. 플러그인은 구문
강조보다 먼저 돌므로, 그린 블록이 코드로 강조되는 일은 없습니다.

## Next.js

```js [next.config.mjs]
import createMDX from '@next/mdx';

const withMDX = createMDX({
  options: { remarkPlugins: ['ursula-diagram/remark'] },
});

export default withMDX({ pageExtensions: ['js', 'jsx', 'md', 'mdx'] });
```

Turbopack은 플러그인을 이름으로 받으므로 문자열로 적습니다. 옵션을 줄 때는
`[['ursula-diagram/remark', { maxWidth: 720 }]]`처럼 씁니다. 다른 unified 파이프라인에는 함수를 넘깁니다.
`unified().use(remarkParse).use(remarkUrsula).use(remarkRehype)`처럼 씁니다.

## 그리지 못한 블록

빌드는 계속됩니다. 플러그인은 파일, 블록이 시작하는 줄, 오류의 첫 줄을 한 줄로 출력하고, 페이지에는 그 블록을 원래의
코드 블록으로 남깁니다.

```text
ursula-diagram: guide/page.md:15: line 2: expected a node id near ''
```

`line 2`는 블록 안의 줄입니다. 힌트까지 담은 전체 메시지는 같은 글을 명령에 주면 볼 수 있습니다. Docusaurus는 한
페이지를 서버용과 브라우저용으로 한 번씩 컴파일하므로 이 줄을 두 번 출력합니다. 그런 블록에서 빌드를 멈추려면
`onError: 'throw'`를 줍니다.

## 옵션

두 플러그인이 같은 옵션을 받습니다.

| 옵션 | 기본값 | 하는 일 |
| --- | --- | --- |
| `lang` | `'mermaid'` | 그릴 코드 블록의 언어입니다. 다른 언어의 블록은 그대로 둡니다. |
| `className` | `'ursula-diagram'` | 그림을 감싸는 `<div>`의 클래스입니다. |
| `onError` | `'warn'` | `'warn'`은 위의 줄을 출력하고 코드 블록을 남깁니다. `'throw'`는 그 줄과 함께 빌드를 멈춥니다. |
| `maxWidth` | 없음 | 그림의 최대 폭(픽셀)입니다. 더 넓은 그림은 `render`에서처럼 폭에 맞게 다시 배치합니다. |
| `legend` | 그린 그대로 | `false`면 범례를 빼고, 선 종류별 이름을 주면 범례의 글을 바꿉니다. `render`의 옵션과 같습니다. |

이 사이트는 `lang: 'drawing'`으로 씁니다. 이 사이트의 `mermaid` 블록은 독자가 복사할 Mermaid 글을 보여 주기
때문입니다.

## 크기

그림은 제 폭과 높이를 갖습니다. 넓은 그림을 본문 폭 안에 두려면 이렇게 씁니다.

```css
.ursula-diagram svg {
  max-width: 100%;
  height: auto;
}
```

## 밝은 화면과 어두운 화면

그림은 모든 색을 `--ursula-*` 변수에서 읽고, 색마다 밝은 값과 어두운 값을 함께 담습니다([색 바꾸기](/ko/guide/colours)).
페이지가 변수를 정하지 않으면 그림은 보는 사람의 시스템 설정(`prefers-color-scheme`)을 따릅니다. 화면 모드 스위치가
없는 사이트는 이대로 맞고, CSS가 필요 없습니다.

화면 모드 스위치가 있는 사이트는 변수를 정해야 합니다. 정하지 않으면 시스템이 어두운 모드일 때 밝게 바꾼 페이지에서도
그림이 어둡게 남습니다. 감싸는 요소에 밝은 값을 정하고, 스위치가 페이지에 붙이는 선택자 아래에 어두운 값을 정합니다.

```css
.ursula-diagram {
  --ursula-fg: #201f1e;
  --ursula-muted: #5b5b59;
  --ursula-faint: #878685;
  --ursula-line: #565554;
  --ursula-border: #484846;
  --ursula-hair: #e2e1e0;
  --ursula-surface: #fcfcfa;
  --ursula-lane: #efeeed;
  --ursula-chip-fill: #f1f0ef;
  --ursula-accent: #82641c;
  --ursula-start-fill: #e5c37a;
  --ursula-accent-tint: #f6ecd7;
  --ursula-on-accent: #201f1e;
  --ursula-bar: #c8c7c6;
  --ursula-tint-outer: #f4f3f1;
  --ursula-tint-inner: #f6f5f3;
  --ursula-tint-chip: #ebeae8;
  --ursula-s1: #82641c;
  --ursula-s1-tint: #f1e7d2;
  --ursula-s2: #007883;
  --ursula-s2-tint: #d2eef1;
  --ursula-s3: #98524d;
  --ursula-s3-tint: #fce1de;
  --ursula-s4: #437746;
  --ursula-s4-tint: #dceedc;
  --ursula-s5: #878685;
  --ursula-s5-tint: #efeeed;
  --ursula-s6: #a5a4a3;
  --ursula-s6-tint: #efeeed;
  --ursula-s7: #5b5b59;
  --ursula-s7-tint: #efeeed;
  --ursula-s8: #c8c7c6;
  --ursula-s8-tint: #efeeed;
}
.dark .ursula-diagram {
  --ursula-fg: #efeeec;
  --ursula-muted: #b2b1af;
  --ursula-faint: #757472;
  --ursula-line: #a5a4a2;
  --ursula-border: #bebdbb;
  --ursula-hair: #2c2b2a;
  --ursula-surface: #171614;
  --ursula-lane: #252422;
  --ursula-chip-fill: #252422;
  --ursula-accent: #dab975;
  --ursula-start-fill: #dab975;
  --ursula-accent-tint: #372c15;
  --ursula-on-accent: #171614;
  --ursula-bar: #434241;
  --ursula-tint-outer: #1e1d1b;
  --ursula-tint-inner: #1c1b19;
  --ursula-tint-chip: #262523;
  --ursula-s1: #cdad69;
  --ursula-s1-tint: #3f3112;
  --ursula-s2: #5ec3ce;
  --ursula-s2-tint: #093a3f;
  --ursula-s3: #e79a93;
  --ursula-s3-tint: #492826;
  --ursula-s4: #8bc18c;
  --ursula-s4-tint: #223a23;
  --ursula-s5: #757472;
  --ursula-s5-tint: #252422;
  --ursula-s6: #6a6967;
  --ursula-s6-tint: #252422;
  --ursula-s7: #b2b1af;
  --ursula-s7-tint: #252422;
  --ursula-s8: #434241;
  --ursula-s8-tint: #252422;
}
```

위의 선택자 `.dark`는 VitePress의 것입니다. 다른 사이트는 이렇게 씁니다.

| 사이트 | 어두운 값의 선택자 |
| --- | --- |
| VitePress | `.dark .ursula-diagram` |
| Docusaurus | `[data-theme='dark'] .ursula-diagram` |
| Astro(Starlight) | `[data-theme='dark'] .ursula-diagram` |
| Next.js(next-themes) | `attribute` 설정에 따라 `.dark .ursula-diagram` 또는 `[data-theme='dark'] .ursula-diagram` |
| 직접 만든 스위치 | 스위치가 붙이는 클래스나 속성을 `.ursula-diagram` 앞에 적습니다 |

사이트 전체에서 색 하나를 바꾸려면 두 블록에서 그 변수의 값을 바꿉니다.
