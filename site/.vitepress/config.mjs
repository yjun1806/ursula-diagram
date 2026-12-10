import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';
// The package's own markdown-it plugin, from this checkout's build (scripts/prepare.mjs asks for the build first).
import markdownItUrsula from '../../dist/markdown-it.js';
import { TYPES } from './examples/types.mjs';
import { glanceFences } from './examples/glance.mjs';
import { mermaidFences } from './mermaid-fence.mjs';
import { ursulaOutputs } from './ursula-output.mjs';
import { pageDataFromParams, seoHead, sitemap } from './seo.mjs';
import { verificationHead } from './verification.mjs';
import { writeLlms } from './llms/index.mjs';

const repo = 'https://github.com/yjun1806/ursula-diagram';
const base = '/ursula-diagram/';
const name = 'ursula-diagram';
const description = 'A Mermaid CLI and library that renders Mermaid to SVG and terminal text without a browser, with errors an AI coding agent can fix alone.';
// The version in the nav is the one in the repository's package.json, read at build time.
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

// On an English page, a visitor whose browser puts Korean first goes to the same page under /ko/, with the query and
// the hash (a playground link keeps its drawing). Once the visitor picks a language in the menu, this never runs again.
const languageRedirect = `(function () {
  try {
    var base = ${JSON.stringify(base)};
    var path = location.pathname;
    if (path === base.slice(0, -1)) path = base;
    if (path.indexOf(base) !== 0 || path.indexOf(base + 'ko/') === 0 || path === base + 'ko') return;
    try { if (localStorage.getItem('ursula-lang')) return; } catch (e) {}
    var first = (navigator.languages && navigator.languages[0]) || navigator.language || '';
    if (!/^ko\\b/i.test(first)) return;
    location.replace(base + 'ko/' + path.slice(base.length) + location.search + location.hash);
  } catch (e) {}
})();`;

function sidebar(prefix, t) {
  return [
    {
      text: t.intro,
      items: [
        { text: t.why, link: `${prefix}/guide/why` },
        { text: t.compared, link: `${prefix}/guide/compared` },
        { text: t.quickStart, link: `${prefix}/guide/quick-start` },
      ],
    },
    {
      text: t.drawings,
      items: [
        {
          text: t.examples,
          link: `${prefix}/examples/`,
          collapsed: true,
          items: TYPES.map((type) => ({ text: type.name, link: `${prefix}/examples/${type.id}` })),
        },
        { text: t.useCases, link: `${prefix}/guide/use-cases` },
        { text: t.larger, link: `${prefix}/guide/larger-drawing` },
        { text: t.terminal, link: `${prefix}/guide/terminal` },
      ],
    },
    {
      text: t.reference,
      items: [
        { text: t.formats, link: `${prefix}/guide/output-formats` },
        { text: t.library, link: `${prefix}/guide/library` },
        { text: t.docsPlugins, link: `${prefix}/guide/docs-plugins` },
        { text: t.colours, link: `${prefix}/guide/colours` },
        { text: t.skill, link: `${prefix}/guide/agent-skill` },
        { text: t.action, link: `${prefix}/guide/github-action` },
        { text: t.development, link: `${prefix}/guide/development` },
      ],
    },
    { text: t.playground, link: `${prefix}/playground` },
    { text: t.roadmap, link: `${prefix}/roadmap` },
    { text: t.changelog, link: `${prefix}/changelog` },
  ];
}

const en = {
  code: 'en',
  intro: 'Introduction', why: 'Why ursula', compared: 'Compared with other tools', quickStart: 'Quick start',
  drawings: 'Drawings', examples: 'Examples', useCases: 'Ways to use', larger: 'A larger drawing', terminal: 'In a terminal',
  reference: 'Reference', formats: 'Output formats', library: 'Library', docsPlugins: 'Docs build plugins', colours: 'Colours', skill: 'Agent skill', action: 'GitHub Action', development: 'Development',
  playground: 'Playground', roadmap: 'Roadmap', changelog: 'Changelog', guide: 'Guide', releases: 'Release notes',
};
const ko = {
  code: 'ko',
  intro: '소개', why: '왜 ursula인가', compared: '다른 도구와 비교', quickStart: '빠른 시작',
  drawings: '그림', examples: '예제', useCases: '쓰는 방법', larger: '큰 그림', terminal: '터미널에서',
  reference: '참고', formats: '출력 형식', library: '라이브러리', docsPlugins: '문서 빌드 플러그인', colours: '색 바꾸기', skill: '에이전트 스킬', action: 'GitHub Action', development: '개발',
  playground: '플레이그라운드', roadmap: '로드맵', changelog: '변경 내역', guide: '안내', releases: '릴리스 노트',
};

function nav(prefix, t) {
  return [
    { text: t.guide, link: `${prefix}/guide/why` },
    { text: t.examples, link: `${prefix}/examples/`, activeMatch: 'examples/' },
    { text: t.useCases, link: `${prefix}/guide/use-cases` },
    { text: t.playground, link: `${prefix}/playground` },
    { text: t.roadmap, link: `${prefix}/roadmap` },
    { text: t.changelog, link: `${prefix}/changelog` },
    {
      text: `v${version}`,
      items: [
        { text: t.releases, link: `${repo}/releases` },
        { text: 'npm', link: `https://www.npmjs.com/package/${name}` },
      ],
    },
  ];
}

export default defineConfig({
  title: name,
  // A page's title becomes "<title> | ursula-diagram"; the home pages set their own title and titleTemplate: false.
  titleTemplate: `:title | ${name}`,
  base,
  cleanUrls: true,
  lastUpdated: false,
  // A `mermaid` fence on this site shows Mermaid text, since the pages are about writing it. The fence a page wants
  // drawn is a `drawing` fence: the plugin draws it into the frame whose colours follow the site's light or dark switch.
  markdown: {
    config: (md) =>
      md
        .use(mermaidFences)
        .use(ursulaOutputs)
        .use(glanceFences, { base })
        .use(markdownItUrsula, { lang: 'drawing', className: 'ursula-diagram ursula-frame', onError: 'throw' }),
  },
  head: [
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: `${base}icon-32.png` }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '16x16', href: `${base}icon-16.png` }],
    ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: `${base}icon-180.png` }],
    ['script', {}, languageRedirect],
    ...verificationHead(),
  ],
  sitemap: sitemap(fileURLToPath(new URL('..', import.meta.url))),
  transformPageData: pageDataFromParams,
  transformHead: seoHead,
  // llms.txt, llms-full.txt and a Markdown twin of every English page, for AI agents (llms/index.mjs).
  buildEnd: (siteConfig) =>
    writeLlms(siteConfig, {
      sidebar: sidebar('', en),
      title: name,
      description,
    }),
  locales: {
    root: {
      label: 'English',
      lang: 'en-US',
      description,
      themeConfig: {
        nav: nav('', en),
        sidebar: sidebar('', en),
        editLink: { pattern: `${repo}/edit/main/site/:path`, text: 'Edit this page on GitHub' },
        footer: { message: 'Released under the MIT License.' },
      },
    },
    ko: {
      label: '한국어',
      lang: 'ko-KR',
      link: '/ko/',
      description: 'Mermaid 글을 브라우저 없이 SVG와 터미널 글자 그림으로 그리는 Mermaid CLI이자 라이브러리입니다. AI 코딩 에이전트가 오류를 보고 스스로 고칩니다.',
      themeConfig: {
        nav: nav('/ko', ko),
        sidebar: sidebar('/ko', ko),
        editLink: { pattern: `${repo}/edit/main/site/:path`, text: 'GitHub에서 이 페이지 고치기' },
        footer: { message: 'MIT 라이선스로 배포합니다.' },
        outline: { level: [2, 3], label: '이 페이지에서' },
        docFooter: { prev: '이전', next: '다음' },
        langMenuLabel: '언어 바꾸기',
        returnToTopLabel: '맨 위로',
        sidebarMenuLabel: '메뉴',
        darkModeSwitchLabel: '화면 모드',
        lightModeSwitchTitle: '밝은 화면으로',
        darkModeSwitchTitle: '어두운 화면으로',
        skipToContentLabel: '본문으로 건너뛰기',
        notFound: {
          title: '페이지를 찾을 수 없습니다',
          quote: '주소가 바뀌었거나 없는 페이지입니다.',
          linkLabel: '첫 화면으로 가기',
          linkText: '첫 화면으로',
        },
      },
    },
  },
  themeConfig: {
    logo: { src: '/icon-180.png', alt: name },
    socialLinks: [{ icon: 'github', link: repo }],
    outline: [2, 3],
    search: {
      provider: 'local',
      options: {
        locales: {
          ko: {
            translations: {
              button: { buttonText: '검색', buttonAriaLabel: '검색' },
              modal: {
                displayDetails: '자세히 보기',
                resetButtonTitle: '검색어 지우기',
                backButtonTitle: '검색 닫기',
                noResultsText: '결과가 없습니다',
                footer: { selectText: '선택', navigateText: '이동', closeText: '닫기' },
              },
            },
          },
        },
      },
    },
  },
  vite: {
    // The playground reads examples/*.mmd from the repository root.
    server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
  },
});
