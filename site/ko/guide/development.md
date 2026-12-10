---
description: 'Mermaid 렌더러 ursula-diagram 개발: 의존성 설치, 타입 검사, 시험 실행, 문서 사이트와 플레이그라운드 실행 방법을 적습니다.'
---

# 개발

저장소에는 엔진(`src/`), 그 시험(`test/`), 에이전트 스킬(`skills/ursula`), 이 사이트(`site/`)가 있습니다. 릴리스 절차는
[RELEASING.md](https://github.com/yjun1806/ursula-diagram/blob/main/RELEASING.md)에 있습니다.

의존성을 설치합니다.

```bash
npm install
```

타입을 검사합니다.

```bash
npx tsc --noEmit
```

느린 대조를 뺀 시험 전체를 돌립니다.

```bash
npm test
```

층 배치 엔진의 느린 대조를 돌립니다. 15분쯤 걸립니다.

```bash
npm run test:rewrite
```

`dist/`와 스킬 안의 명령을 만듭니다. 그림이 바뀌면 다시 돌립니다.

```bash
bun scripts/build.ts
```

그림을 바꾸는 빌드를 했으면 README와 `assets/`에 파일로 둔 출력을 다시 그립니다. 이 출력이 빌드한 명령의 출력과 다르면
`npm test`가 실패합니다.

```bash
npm run docs:sync
```

사이트는 빌드할 때 출력을 직접 그립니다. 방금 만든 `dist/`로 문서 사이트와 플레이그라운드를 띄웁니다.

```bash
cd site && npm install && npm run dev
```

엔진을 바꾸는 풀 리퀘스트를 열기 전에 공식 예시의 그림을 `main`과 비교합니다. 출력된 내용을 풀 리퀘스트에 붙입니다.

```bash
npm run compare
```

풀 리퀘스트 템플릿이 이 출력을 묻습니다.
[`.claude/skills/ursula-dev/`](https://github.com/yjun1806/ursula-diagram/tree/main/.claude/skills/ursula-dev)의 기여자
스킬은 사람이나 에이전트에게 소스 구조, 시험, 풀 리퀘스트 절차를 안내합니다.

Mermaid Docs 워크플로가 주 1회, Mermaid `develop` 브랜치의 문법 문서에 있는 예시를 모두 `main`에서 빌드한 명령으로
그립니다. 그려지지 않는 예시가 있으면 문서 파일, 그림 유형, 오류를 적은 이슈 하나(`mermaid-docs` 라벨)를 열고, 그
이슈가 열려 있는 동안에는 본문을 새 목록으로 바꿉니다. 모두 그려지면 아무것도 하지 않으며 이슈를 닫지도 않습니다.
이슈는 틈을 고친 풀 리퀘스트가 닫습니다. Mermaid가 일부러 틀리게 쓴 예시와 ursula가 아직 읽지 않는 문법은
`scripts/mermaid-docs-skip.json`에 이유와 함께 적습니다. 목록에 있는 예시가 그려지기 시작하면 점검이 바로 알리므로,
엔진이 자라는 만큼 목록이 줄어듭니다. Actions 탭에서 워크플로를 직접 실행할 수 있고, "Dry run"을 켜면 이슈를 바꾸지 않고
이슈 본문만 로그에 출력합니다.

빌드한 파일은 Node 22 이상에서 돕니다. 저장소를 받은 폴더에서는 Node 24 이상이 소스를 바로 실행합니다:
`node src/cli.ts order.mmd --format text`.
