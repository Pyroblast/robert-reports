import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const srcDir = path.join(root, 'src');
const contentDir = path.join(srcDir, 'content', 'reports');
const dataDir = path.join(srcDir, 'data');
const publicDir = path.join(root, 'public');
const distDir = path.join(root, 'dist');

const site = readJson(path.join(dataDir, 'site.json'));
const topics = readJson(path.join(dataDir, 'topics.json'));

cleanDir(distDir);
copyDir(publicDir, distDir);

const reports = fs
  .readdirSync(contentDir)
  .filter((name) => name.endsWith('.md'))
  .map((name) => parseMarkdownFile(path.join(contentDir, name)))
  .filter((report) => !report.draft)
  .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));

const topicMap = new Map(topics.map((topic) => [topic.slug, topic]));
for (const report of reports) {
  report.topicMeta = topicMap.get(report.topic) || { slug: report.topic, name: report.topic, description: '' };
}

const featured = reports.filter((report) => report.featured).slice(0, 3);
const latest = reports.slice(0, 4);

writePage('index.html', renderPage({ title: site.name, description: site.description, pathName: '/' }, renderHome({ site, latest, featured, topics, reports })));
writePage('about/index.html', renderPage({ title: `关于 · ${site.name}`, description: site.description, pathName: '/about/' }, renderAbout({ site, reports, topics })));
writePage('reports/index.html', renderPage({ title: `报告 · ${site.name}`, description: '浏览全部报告', pathName: '/reports/' }, renderReportsIndex({ site, reports, topics })));
writePage('topics/index.html', renderPage({ title: `专题 · ${site.name}`, description: '浏览报告专题', pathName: '/topics/' }, renderTopicsIndex({ site, reports, topics })));
writePage('archive/index.html', renderPage({ title: `归档 · ${site.name}`, description: '按时间归档浏览研究报告', pathName: '/archive/' }, renderArchive({ site, reports })));
writePage('design-demo/index.html', renderPage({ title: `视觉 Demo · ${site.name}`, description: '介于 OpenAI 与 Apple 之间的研究发布视觉方向。', pathName: '/design-demo/', bodyClass: 'page-design-demo' }, renderDesignDemo({ site, reports, featured, topics })));
writePage('design-demo-notion/index.html', renderPage({ title: `Notion 风格 Demo · ${site.name}`, description: '更接近 Notion 中文语境的研究工作空间视觉方向。', pathName: '/design-demo-notion/', bodyClass: 'page-design-notion' }, renderNotionDemo({ site, reports, topics })));

for (const report of reports) {
  writePage(`reports/${report.slug}/index.html`, renderPage({ title: `${report.title} · ${site.name}`, description: report.summary, pathName: `/reports/${report.slug}/` }, renderReportDetail({ site, report, reports })));
}

for (const topic of topics) {
  const topicReports = reports.filter((report) => report.topic === topic.slug);
  writePage(`topics/${topic.slug}/index.html`, renderPage({ title: `${topic.name} · ${site.name}`, description: topic.description, pathName: `/topics/${topic.slug}/` }, renderTopicDetail({ site, topic, reports: topicReports })));
}

console.log(`Built ${reports.length} reports into ${distDir}`);

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function cleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyDir(source, target);
    } else {
      fs.copyFileSync(source, target);
    }
  }
}

function writePage(relativePath, html) {
  const filePath = path.join(distDir, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, html, 'utf8');
}

function parseMarkdownFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`Missing frontmatter in ${filePath}`);
  const [, fm, body] = match;
  const data = parseFrontmatter(fm);
  return {
    ...data,
    body,
    html: markdownToHtml(body),
    excerpt: extractExcerpt(body)
  };
}

function parseFrontmatter(input) {
  const out = {};
  for (const line of input.split('\n')) {
    if (!line.trim()) continue;
    const index = line.indexOf(':');
    const key = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim();
    out[key] = parseValue(value);
  }
  return out;
}

function parseValue(value) {
  if (value.startsWith('[') && value.endsWith(']')) {
    return value
      .slice(1, -1)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map(stripQuotes);
  }
  if (value === 'true') return true;
  if (value === 'false') return false;
  return stripQuotes(value);
}

function stripQuotes(value) {
  return value.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
}

function markdownToHtml(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (line.startsWith('```')) {
      const buffer = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        buffer.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(`<pre><code>${escapeHtml(buffer.join('\n'))}</code></pre>`);
      continue;
    }

    if (/^###\s+/.test(line)) {
      blocks.push(`<h3>${inlineMarkdown(line.replace(/^###\s+/, ''))}</h3>`);
      i += 1;
      continue;
    }

    if (/^##\s+/.test(line)) {
      blocks.push(`<h2>${inlineMarkdown(line.replace(/^##\s+/, ''))}</h2>`);
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const buffer = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        buffer.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(`<blockquote>${buffer.map((item) => inlineMarkdown(item)).join('<br>')}</blockquote>`);
      continue;
    }

    if (/^-\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^-\s+/.test(lines[i])) {
        items.push(`<li>${inlineMarkdown(lines[i].replace(/^-\s+/, ''))}</li>`);
        i += 1;
      }
      blocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${inlineMarkdown(lines[i].replace(/^\d+\.\s+/, ''))}</li>`);
        i += 1;
      }
      blocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const buffer = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !/^(##|###|```|>|-|\d+\.)/.test(lines[i])) {
      buffer.push(lines[i]);
      i += 1;
    }
    blocks.push(`<p>${inlineMarkdown(buffer.join(' '))}</p>`);
  }

  return blocks.join('\n');
}

function inlineMarkdown(input) {
  return escapeHtml(input)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>');
}

function escapeHtml(input) {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function extractExcerpt(markdown) {
  const stripped = markdown.replace(/^#+\s+/gm, '').replace(/[*`>-]/g, '').trim();
  return stripped.slice(0, 140);
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(date);
}

function renderPage(meta, content) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(meta.title)}</title>
  <meta name="description" content="${escapeHtml(meta.description)}">
  <link rel="stylesheet" href="${url('/assets/site.css', meta.pathName)}">
</head>
<body class="${meta.bodyClass || ''}">
  ${renderHeader(meta.pathName)}
  <main class="shell">${content}</main>
  ${renderFooter()}
</body>
</html>`;
}

function renderHeader(pathName) {
  return `<header class="site-header">
    <div class="shell header-inner">
      <a class="brand" href="${url('/', pathName)}">
        <span class="brand-mark">R</span>
        <span class="brand-copy">
          <strong>${site.name}</strong>
          <span>${site.tagline}</span>
        </span>
      </a>
      <nav class="nav">
        ${site.nav.map((item) => `<a href="${url(item.href, pathName)}" class="${normalizePath(item.href) === normalizePath(pathName) ? 'active' : ''}">${item.label}</a>`).join('')}
      </nav>
    </div>
  </header>`;
}

function renderFooter() {
  return `<footer class="site-footer">
    <div class="shell site-footer-inner">
      <div class="site-footer-brand">
        <strong>${site.name}</strong>
        <span>${site.tagline}</span>
      </div>
      <div class="site-footer-note">单仓库整理内容，统一构建发布，保持稳定公开链接。</div>
    </div>
  </footer>`;
}

function renderHome({ site, latest, featured, topics, reports }) {
  const spotlight = featured[0] || reports[0];
  const shelf = reports.filter((report) => report.slug !== spotlight.slug).slice(0, 3);
  return `
<section class="workspace-hero">
  <div class="workspace-copy">
    <div class="page-kicker">研究工作台</div>
    <h1>${site.name}</h1>
    <p class="page-intro">${site.description} 用一个固定仓库，把持续新增的内容统一整理成可长期访问的公开页面。</p>
    <div class="hero-actions">
      <a class="button" href="${url('/reports/', '/')}">打开报告库</a>
      <a class="button secondary" href="${url('/about/', '/')}">查看发布说明</a>
    </div>
    <div class="stat-grid">
      ${renderStatCard(String(reports.length), '已发布报告')}
      ${renderStatCard(String(topics.length), '核心专题')}
      ${renderStatCard(String(featured.length), '精选内容')}
      ${renderStatCard('单仓库', '当前发布方式')}
    </div>
  </div>
  <div class="workspace-board">
    <div class="board-head">
      <strong>报告数据库</strong>
      <span>${reports.length} 条记录</span>
    </div>
    <div class="workspace-search">搜索标题、标签或专题</div>
    <div class="collection-list collection-list-compact">
      ${latest.map((report) => renderCollectionRow(report, { currentPath: '/', compact: true })).join('')}
    </div>
  </div>
</section>

<section class="section">
  <div class="section-head">
    <div>
      <div class="section-label">本周优先阅读</div>
      <h2>先从最值得打开的几篇开始。</h2>
    </div>
    <a class="section-link" href="${url('/reports/', '/')}">查看全部报告</a>
  </div>
  <div class="feature-grid">
    <article class="feature-spotlight">
      <div class="meta-row">
        <span class="meta-pill">${spotlight.topicMeta.name}</span>
        <span class="meta-pill">${spotlight.type}</span>
        <span class="meta-pill">${formatDate(spotlight.publishedAt)}</span>
      </div>
      <h3><a href="${url(`/reports/${spotlight.slug}/`, '/')}">${spotlight.title}</a></h3>
      <p>${spotlight.summary}</p>
      <div class="tag-row">${spotlight.tags.map((tag) => `<span class="tag">${tag}</span>`).join('')}</div>
      <a class="section-link" href="${url(`/reports/${spotlight.slug}/`, '/')}">打开这篇报告</a>
    </article>
    <div class="feature-shelf">${shelf.map((report) => renderReportCard(report, { currentPath: '/' })).join('')}</div>
  </div>
</section>

<section class="section">
  <div class="section-head">
    <div>
      <div class="section-label">专题目录</div>
      <h2>把内容收纳进更清晰的研究主线。</h2>
    </div>
    <a class="section-link" href="${url('/topics/', '/')}">查看全部专题</a>
  </div>
  <div class="topic-board">${topics.map((topic) => renderTopicCard(topic, reports.filter((report) => report.topic === topic.slug), '/')).join('')}</div>
</section>

<section class="section">
  <div class="section-head">
    <div>
      <div class="section-label">最近更新</div>
      <h2>所有新内容都会回到这一个工作台里。</h2>
    </div>
  </div>
  <div class="collection-board">
    <div class="board-head">
      <strong>最新记录</strong>
      <span>${reports.length} 条内容</span>
    </div>
    <div class="collection-list">${reports.map((report) => renderCollectionRow(report, { currentPath: '/' })).join('')}</div>
  </div>
</section>`;
}

function renderDesignDemo({ site, reports, featured, topics }) {
  const spotlight = featured[0] || reports[0];
  const shelf = reports.filter((report) => report.slug !== spotlight.slug).slice(0, 3);
  const perspective = topics.slice(0, 3);

  return `
<section class="demo-hero">
  <div class="demo-hero-copy">
    <div class="demo-kicker">Visual Direction Demo</div>
    <h1>让研究站更像一个精致、可信、公开可访问的产品首页。</h1>
    <p class="demo-lead">这版 demo 把内容站从“静态档案馆”往前推一步。保留研究感和秩序感，但用更轻的表面、更克制的层次、更明确的产品语言，让它更接近 OpenAI 和 Apple 之间的气质。</p>
    <div class="hero-actions">
      <a class="button" href="${url(`/reports/${spotlight.slug}/`, '/design-demo/')}">查看示例报告</a>
      <a class="button secondary" href="${url('/reports/', '/design-demo/')}">进入内容库</a>
    </div>
    <div class="demo-hero-notes">
      <span>安静的白色界面</span>
      <span>更强的产品感</span>
      <span>稳定的公开链接</span>
    </div>
  </div>
  <div class="demo-stage">
    <div class="demo-window">
      <div class="demo-window-top">
        <span></span><span></span><span></span>
      </div>
      <div class="demo-window-body">
        <div class="demo-command">What changed in AI products this week?</div>
        <div class="demo-window-grid">
          <article class="demo-window-card">
            <span class="demo-eyebrow">Featured report</span>
            <h2>${spotlight.title}</h2>
            <p>${spotlight.summary}</p>
          </article>
          <div class="demo-window-stack">
            ${shelf.slice(0, 2).map((report) => `<article class="demo-mini-surface"><strong>${report.title}</strong><span>${report.topicMeta ? report.topicMeta.name : report.topic}</span></article>`).join('')}
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="demo-signal-grid">
  <article class="demo-signal">
    <span class="demo-eyebrow">Signal 01</span>
    <strong>Single repo, single brand surface</strong>
    <p>所有 HTML 和报告都收纳进同一套导航、样式和内容结构里，像一个产品，而不是一堆临时页面。</p>
  </article>
  <article class="demo-signal">
    <span class="demo-eyebrow">Signal 02</span>
    <strong>More product, less portal</strong>
    <p>减少“媒体堆叠感”，提高留白、层次和入口清晰度，让它看起来更像精心打磨过的工具或发布平台。</p>
  </article>
  <article class="demo-signal">
    <span class="demo-eyebrow">Signal 03</span>
    <strong>Calm enough for serious writing</strong>
    <p>正文仍然保持稳定、克制和可信，让长文研究不会被视觉噪音打断。</p>
  </article>
</section>

<section class="demo-section">
  <div class="demo-section-head">
    <div>
      <div class="demo-kicker">Content Showcase</div>
      <h2>首页像产品入口，内容像高质量资产。</h2>
    </div>
    <a class="demo-inline-link" href="${url('/topics/', '/design-demo/')}">查看所有专题</a>
  </div>
  <div class="demo-showcase-grid">
    <article class="demo-spotlight">
      <div class="meta-row">
        <span class="meta-pill">${spotlight.topicMeta.name}</span>
        <span class="meta-pill">${formatDate(spotlight.publishedAt)}</span>
        <span class="meta-pill">${spotlight.readTime}</span>
      </div>
      <h3><a href="${url(`/reports/${spotlight.slug}/`, '/design-demo/')}">${spotlight.title}</a></h3>
      <p>${spotlight.summary}</p>
      <div class="demo-chip-row">${spotlight.tags.map((tag) => `<span class="tag">${tag}</span>`).join('')}</div>
      <a class="demo-inline-link" href="${url(`/reports/${spotlight.slug}/`, '/design-demo/')}">Open report</a>
    </article>
    <div class="demo-shelf">
      ${shelf.map((report) => `<article class="demo-shelf-card">
        <div class="meta-row">
          <span class="meta-pill">${report.topicMeta.name}</span>
          <span class="meta-pill">${report.readTime}</span>
        </div>
        <h3><a href="${url(`/reports/${report.slug}/`, '/design-demo/')}">${report.title}</a></h3>
        <p>${report.summary}</p>
      </article>`).join('')}
    </div>
  </div>
</section>

<section class="demo-reading-preview">
  <div class="demo-reading-copy">
    <div class="demo-kicker">Reading Experience</div>
    <h2>详情页保留研究感，但外层壳更像现代产品。</h2>
    <p class="demo-reading-summary">${spotlight.summary}</p>
    <div class="demo-reading-body">
      <p>首页负责建立可信的第一印象，详情页负责承接深度阅读。这个方向会把表层 UI 做得更轻、更稳，同时把正文阅读区做得更干净。</p>
      <blockquote>你最终要发布的不是一篇篇孤立 HTML，而是一个会持续累积、可以长期访问、并且有品牌感的公开研究产品。</blockquote>
      <p>这意味着每次新增内容都不是“重新做一个站”，而是在一个现成壳里添加一个新的高质量页面。</p>
    </div>
  </div>
  <aside class="demo-reading-side">
    <section class="demo-side-panel">
      <span class="demo-eyebrow">Structure</span>
      <strong>${reports.length} reports</strong>
      <p>围绕稳定链接、统一卡片、统一详情模板来累计内容。</p>
    </section>
    <section class="demo-side-panel">
      <span class="demo-eyebrow">Perspective</span>
      <ul>
        ${perspective.map((topic) => `<li>${topic.name}</li>`).join('')}
      </ul>
    </section>
  </aside>
</section>

<section class="demo-principles">
  <article class="demo-principle">
    <span class="demo-eyebrow">Typography</span>
    <h3>大标题更克制，正文更安静</h3>
    <p>用更充足的留白和更紧凑的标题节奏，拉近到 Apple 式的高级感，同时保留 OpenAI 式的理性表达。</p>
  </article>
  <article class="demo-principle">
    <span class="demo-eyebrow">Surfaces</span>
    <h3>白色表面 + 轻玻璃感</h3>
    <p>主要用近白色表面、细边框和柔和阴影建立层次，而不是靠重色块或很强的杂志排版去吸引注意。</p>
  </article>
  <article class="demo-principle">
    <span class="demo-eyebrow">Product Framing</span>
    <h3>入口先讲价值，再进入内容</h3>
    <p>首页不只是“文章列表”，而是一个公开产品的门面。内容被组织成资产，而不是简单信息流。</p>
  </article>
</section>`;
}

function renderNotionDemo({ site, reports, topics }) {
  const spotlight = reports[0];
  const recent = reports.slice(0, 4);
  const topicList = topics.slice(0, 4);

  return `
<section class="notion-demo-hero">
  <div class="notion-demo-copy">
    <div class="notion-demo-badge">Notion-Inspired Chinese Demo</div>
    <h1>像一个更适合中文阅读、整理和发布的研究工作空间。</h1>
    <p class="notion-demo-lead">${site.name} 不一定要做成“媒体首页”。这版 demo 更强调工作台、数据库和文档感，让新增内容像在一个稳定系统里沉淀，而不是一次次搭建新的页面。</p>
    <div class="hero-actions">
      <a class="button" href="${url('/reports/', '/design-demo-notion/')}">打开报告库</a>
      <a class="button secondary" href="${url(`/reports/${spotlight.slug}/`, '/design-demo-notion/')}">查看示例报告</a>
    </div>
    <div class="notion-demo-points">
      <span>更适合中文排版</span>
      <span>更强数据库感</span>
      <span>更像长期工作空间</span>
    </div>
  </div>
  <div class="notion-demo-workbench">
    <aside class="notion-demo-sidebar">
      <div class="notion-demo-sidebar-title">Workspace</div>
      <a class="active" href="${url('/reports/', '/design-demo-notion/')}">报告数据库</a>
      <a href="${url('/topics/', '/design-demo-notion/')}">专题目录</a>
      <a href="${url('/archive/', '/design-demo-notion/')}">发布时间轴</a>
      <a href="${url('/about/', '/design-demo-notion/')}">发布说明</a>
    </aside>
    <div class="notion-demo-panel">
      <div class="notion-demo-toolbar">
        <span>全部报告</span>
        <span>${reports.length} 条记录</span>
      </div>
      <div class="notion-demo-search">搜索标题、标签或专题</div>
      <div class="notion-demo-table">
        ${recent.map((report) => `<article class="notion-demo-row">
          <div>
            <strong>${report.title}</strong>
            <span>${report.summary}</span>
          </div>
          <span>${report.topicMeta ? report.topicMeta.name : report.topic}</span>
          <span>${formatDate(report.publishedAt)}</span>
        </article>`).join('')}
      </div>
    </div>
  </div>
</section>

<section class="notion-demo-highlights">
  <article class="notion-demo-note">
    <span class="notion-demo-label">中文适配</span>
    <h2>标题节奏更稳，段落留白更宽。</h2>
    <p>减少过强的负字距和超大的英文式标题，把阅读感调回更适合中文的密度，长文会更耐看。</p>
  </article>
  <article class="notion-demo-note">
    <span class="notion-demo-label">结构感</span>
    <h2>更像数据库与文档的组合，而不是一组营销卡片。</h2>
    <p>首页承担“内容工作台”的作用，用户一眼能看出这里可以查找、归类、持续扩展。</p>
  </article>
  <article class="notion-demo-note">
    <span class="notion-demo-label">公开发布</span>
    <h2>工作空间气质和公域链接可以同时成立。</h2>
    <p>虽然借鉴的是 Notion 的 calm workspace 语言，但最终呈现的仍然是一个可以对外访问的研究产品。</p>
  </article>
</section>

<section class="notion-demo-layout">
  <article class="notion-demo-doc">
    <div class="notion-demo-doc-head">
      <span class="notion-demo-label">示例文档</span>
      <h2>${spotlight.title}</h2>
      <p>${spotlight.summary}</p>
    </div>
    <div class="notion-demo-doc-body">
      <h3>问题定义</h3>
      <p>如果目标是把 AI 生成的 HTML 持续沉淀为公域可访问页面，最重要的不是每次单独部署，而是提供一个稳定、统一的承载空间。</p>
      <div class="notion-demo-callout">把“新增一个页面”变成“往一个现成系统里新增一条内容”。这会让发布更轻，也更容易积累品牌感。</div>
      <h3>工作方式</h3>
      <ul>
        <li>新增报告时沿用统一模板与元信息。</li>
        <li>所有内容自动进入列表、专题和归档。</li>
        <li>公开链接稳定，长期可追溯。</li>
      </ul>
    </div>
  </article>
  <aside class="notion-demo-meta">
    <section class="notion-demo-meta-card">
      <span class="notion-demo-label">内容属性</span>
      <ul>
        <li>${reports.length} 篇报告</li>
        <li>${topics.length} 个专题</li>
        <li>统一目录结构</li>
        <li>静态构建发布</li>
      </ul>
    </section>
    <section class="notion-demo-meta-card">
      <span class="notion-demo-label">常用视图</span>
      <div class="notion-demo-chip-list">
        <span>全部</span>
        <span>精选</span>
        <span>按专题</span>
        <span>按时间</span>
        <span>按标签</span>
      </div>
    </section>
    <section class="notion-demo-meta-card">
      <span class="notion-demo-label">研究主线</span>
      <div class="notion-demo-topic-list">
        ${topicList.map((topic) => `<a href="${url(`/topics/${topic.slug}/`, '/design-demo-notion/')}">${topic.name}</a>`).join('')}
      </div>
    </section>
  </aside>
</section>

<section class="notion-demo-library">
  <div class="notion-demo-library-head">
    <div>
      <div class="notion-demo-badge">Library</div>
      <h2>像模板库一样浏览内容资产。</h2>
    </div>
    <a class="notion-demo-text-link" href="${url('/reports/', '/design-demo-notion/')}">查看完整报告库</a>
  </div>
  <div class="notion-demo-card-grid">
    ${recent.map((report) => `<article class="notion-demo-library-card">
      <span class="notion-demo-label">${report.topicMeta ? report.topicMeta.name : report.topic}</span>
      <h3><a href="${url(`/reports/${report.slug}/`, '/design-demo-notion/')}">${report.title}</a></h3>
      <p>${report.summary}</p>
      <div class="notion-demo-card-foot">
        <span>${report.readTime}</span>
        <span>${formatDate(report.publishedAt)}</span>
      </div>
    </article>`).join('')}
  </div>
</section>`;
}

function renderReportsIndex({ site, reports, topics }) {
  return `
<section class="page-head page-head-wide">
  <div class="page-kicker">报告数据库</div>
  <h1>所有报告都在一个统一视图里。</h1>
  <p>${site.description} 你可以从这里直接进入详情页，也可以沿着专题继续展开。</p>
</section>
<div class="filter-bar">
  <a class="active" href="${url('/reports/', '/reports/')}">全部</a>
  ${topics.map((topic) => `<a href="${url(`/topics/${topic.slug}/`, '/reports/')}">${topic.name}</a>`).join('')}
</div>
<section class="collection-board">
  <div class="board-head">
    <strong>全部报告</strong>
    <span>${reports.length} 条记录</span>
  </div>
  <div class="collection-list">${reports.map((report) => renderCollectionRow(report, { currentPath: '/reports/' })).join('')}</div>
</section>`;
}

function renderTopicsIndex({ topics, reports }) {
  return `
<section class="page-head page-head-wide">
  <div class="page-kicker">专题目录</div>
  <h1>按研究主线进入，而不是只按时间浏览。</h1>
  <p>每个专题都像一个持续扩展的页面集合，帮助你把零散判断放回更稳定的上下文里。</p>
</section>
<section class="topic-board">${topics.map((topic) => renderTopicCard(topic, reports.filter((report) => report.topic === topic.slug), '/topics/')).join('')}</section>`;
}

function renderTopicDetail({ topic, reports }) {
  return `
<section class="page-head page-head-wide">
  <div class="page-kicker">专题</div>
  <h1>${topic.name}</h1>
  <p>${topic.description}</p>
  <div class="inline-meta">
    <span>${reports.length} 篇报告</span>
    <span>持续更新中</span>
  </div>
</section>
<section class="collection-board">
  <div class="board-head">
    <strong>${topic.name} 下的内容</strong>
    <span>${reports.length} 条记录</span>
  </div>
  <div class="collection-list">${reports.map((report) => renderCollectionRow(report, { currentPath: `/topics/${topic.slug}/` })).join('')}</div>
</section>`;
}

function renderAbout({ site, reports, topics }) {
  return `
<section class="page-head page-head-wide">
  <div class="page-kicker">关于这个站</div>
  <h1>一个为持续发布研究内容准备的公开工作台。</h1>
  <p>${site.name} 的目标不是追求信息流，而是用统一结构把研究内容沉淀成长期资产。</p>
</section>
<section class="info-grid">
  <article class="info-card">
    <div class="section-label">为什么做这个站</div>
    <h2>把一次次单独发布，变成一次长期积累。</h2>
    <p>这里的每一篇内容都会进入统一目录、专题和归档，而不是变成一个孤立的 HTML 文件。</p>
  </article>
  <article class="info-card">
    <div class="section-label">当前结构</div>
    <h2>固定仓库、统一模板、统一发布。</h2>
    <p>内容从同一个仓库进入站点，样式、路径和信息结构保持一致，因此每次新增都只是在已有系统中补一条内容。</p>
  </article>
  <article class="info-card">
    <div class="section-label">站点范围</div>
    <h2>${reports.length} 篇报告，${topics.length} 个专题。</h2>
    <p>当前内容主要覆盖 AI 产品、智能体、Fintech 与 AI Coding 工具，后续会继续沿着这些主线扩展。</p>
  </article>
</section>
<section class="collection-board">
  <div class="board-head">
    <strong>当前工作流</strong>
    <span>统一收录与发布</span>
  </div>
  <div class="process-list">
    <article class="process-step"><strong>1. 新增内容</strong><span>在 <code>src/content/reports/</code> 中补一篇 Markdown 报告。</span></article>
    <article class="process-step"><strong>2. 统一构建</strong><span>脚本自动生成首页、列表页、专题页、归档页和详情页。</span></article>
    <article class="process-step"><strong>3. 统一发布</strong><span>推送整个仓库，就能得到一组稳定可访问的公开链接。</span></article>
  </div>
</section>`;
}

function renderArchive({ reports }) {
  const groups = new Map();
  for (const report of reports) {
    const year = report.publishedAt.slice(0, 4);
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year).push(report);
  }
  return `
<section class="page-head page-head-wide">
  <div class="page-kicker">归档</div>
  <h1>按时间回看这些内容是如何累积起来的。</h1>
  <p>归档页适合快速浏览某一段时间内的判断、主题变化和更新密度。</p>
</section>
<div class="archive-stack">
${Array.from(groups.entries()).map(([year, entries]) => `
<section class="archive-year">
  <div class="archive-year-head">
    <h2>${year}</h2>
    <span>${entries.length} 条记录</span>
  </div>
  <div class="collection-list">${entries.map((report) => renderCollectionRow(report, { currentPath: '/archive/' })).join('')}</div>
</section>`).join('')}
</div>`;
}

function renderReportDetail({ report, reports }) {
  const related = reports.filter((item) => item.slug !== report.slug && (item.topic === report.topic || item.tags.some((tag) => report.tags.includes(tag)))).slice(0, 3);
  return `
<nav class="doc-breadcrumbs">
  <a href="${url('/', `/reports/${report.slug}/`)}">首页</a>
  <span>/</span>
  <a href="${url('/reports/', `/reports/${report.slug}/`)}">报告</a>
  <span>/</span>
  <a href="${url(`/topics/${report.topic}/`, `/reports/${report.slug}/`)}">${report.topicMeta.name}</a>
</nav>
<article class="article-layout">
  <section class="article-doc">
    <header class="article-doc-head">
      <div class="page-kicker">${report.type}</div>
      <h1>${report.title}</h1>
      <p class="article-summary">${report.summary}</p>
      <div class="property-grid">
        <div class="property-item"><span>专题</span><strong>${report.topicMeta.name}</strong></div>
        <div class="property-item"><span>发布时间</span><strong>${formatDate(report.publishedAt)}</strong></div>
        <div class="property-item"><span>最后更新</span><strong>${formatDate(report.updatedAt)}</strong></div>
        <div class="property-item"><span>阅读时长</span><strong>${report.readTime}</strong></div>
      </div>
      <div class="tag-row">${report.tags.map((tag) => `<span class="tag">${tag}</span>`).join('')}</div>
    </header>
    <div class="article-body">${report.html}</div>
  </section>
  <aside class="article-side">
    <section class="meta-card">
      <div class="meta-card-label">页面属性</div>
      <ul class="meta-list">
        <li><span>内容类型</span><strong>${report.type}</strong></li>
        <li><span>所属专题</span><strong>${report.topicMeta.name}</strong></li>
        <li><span>发布时间</span><strong>${formatDate(report.publishedAt)}</strong></li>
        <li><span>阅读时长</span><strong>${report.readTime}</strong></li>
      </ul>
    </section>
    <section class="meta-card">
      <div class="meta-card-label">延伸阅读</div>
      <ul class="related-list">
        ${related.length ? related.map((item) => `<li><a href="${url(`/reports/${item.slug}/`, `/reports/${report.slug}/`)}">${item.title}</a></li>`).join('') : '<li>后续会继续补充。</li>'}
      </ul>
      <a class="section-link" href="${url(`/topics/${report.topic}/`, `/reports/${report.slug}/`)}">查看同专题内容</a>
    </section>
  </aside>
</article>`;
}

function renderReportCard(report, { currentPath = '/' } = {}) {
  return `<article class="surface-card">
    <div class="meta-row">
      <span class="meta-pill">${report.topicMeta.name}</span>
      <span class="meta-pill">${report.readTime}</span>
    </div>
    <h3><a href="${url(`/reports/${report.slug}/`, currentPath)}">${report.title}</a></h3>
    <p>${report.summary}</p>
    <div class="card-footer">
      <span>${formatDate(report.publishedAt)}</span>
      <a href="${url(`/reports/${report.slug}/`, currentPath)}">打开</a>
    </div>
  </article>`;
}

function renderTopicCard(topic, reports, currentPath = '/') {
  return `<article class="topic-surface">
    <div class="meta-row">
      <span class="page-kicker page-kicker-small">专题</span>
      <span class="meta-pill">${reports.length} 篇报告</span>
    </div>
    <h3><a href="${url(`/topics/${topic.slug}/`, currentPath)}">${topic.name}</a></h3>
    <p>${topic.description}</p>
    <div class="topic-footer">
      <span>${reports[0] ? reports[0].title : '等待收录新内容'}</span>
      <a href="${url(`/topics/${topic.slug}/`, currentPath)}">进入专题</a>
    </div>
  </article>`;
}

function renderCollectionRow(report, { currentPath = '/', compact = false } = {}) {
  return `<article class="collection-row ${compact ? 'compact' : ''}">
    <div class="collection-main">
      <h3><a href="${url(`/reports/${report.slug}/`, currentPath)}">${report.title}</a></h3>
      ${compact ? '' : `<p>${report.summary}</p>`}
      ${compact ? '' : `<div class="tag-row">${report.tags.slice(0, 3).map((tag) => `<span class="tag">${tag}</span>`).join('')}</div>`}
    </div>
    <div class="collection-side">
      <span>${report.topicMeta.name}</span>
      <span>${report.type}</span>
      <span>${formatDate(report.publishedAt)}</span>
      <span>${report.readTime}</span>
    </div>
  </article>`;
}

function renderStatCard(value, label) {
  return `<article class="stat-card"><strong>${value}</strong><span>${label}</span></article>`;
}

function normalizePath(input) {
  return input.endsWith('/') ? input : `${input}/`;
}

function asset(targetPath, currentPath) {
  if (currentPath === '/' || currentPath === '') return targetPath;
  const depth = normalizePath(currentPath).split('/').filter(Boolean).length;
  return `${'../'.repeat(depth)}${targetPath.replace(/^\//, '')}`;
}

function withBase(targetPath) {
  const basePath = (site.basePath || '').replace(/\/$/, '');
  if (!basePath) return targetPath;
  return `${basePath}${targetPath}`;
}

function url(targetPath, currentPath) {
  return asset(withBase(targetPath), currentPath);
}
