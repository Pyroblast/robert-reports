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
<body>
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
      <div>${site.name} · ${site.tagline}</div>
      <div>内容以研究归档为主，当前版本为 MVP。</div>
    </div>
  </footer>`;
}

function renderHome({ site, latest, featured, topics, reports }) {
  return `
<section class="hero">
  <div class="hero-card">
    <div class="eyebrow">AI 研究报告汇总</div>
    <h1>${site.name}</h1>
    <p class="lead">${site.tagline} 把零散研究整理成稳定可访问的公开链接，像档案馆一样组织，像出版物一样阅读。</p>
    <div class="hero-actions">
      <a class="button" href="${url('/reports/', '/')}">查看全部报告</a>
      <a class="button secondary" href="${url('/topics/', '/')}">浏览专题</a>
    </div>
  </div>
  <aside class="hero-side hero-card">
    <div class="note">
      <div class="eyebrow">研究站状态</div>
      <p class="muted">当前版本采用单仓库 + 静态构建方式，每篇报告拥有稳定详情页，可继续扩展为专题、归档与系列合集。</p>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><strong>${reports.length}</strong><span>已发布报告</span></div>
      <div class="kpi"><strong>${topics.length}</strong><span>核心专题</span></div>
      <div class="kpi"><strong>${featured.length}</strong><span>精选内容</span></div>
      <div class="kpi"><strong>MVP</strong><span>当前阶段</span></div>
    </div>
  </aside>
</section>

<section class="section">
  <div class="section-head">
    <div>
      <div class="eyebrow">最新更新</div>
      <h2>刚刚整理好的报告</h2>
    </div>
    <a class="muted" href="${url('/reports/', '/')}">查看全部</a>
  </div>
  <div class="cards">${latest.map((report, index) => renderReportCard(report, { featured: index === 0, currentPath: '/' })).join('')}</div>
</section>

<section class="section">
  <div class="section-head">
    <div>
      <div class="eyebrow">专题入口</div>
      <h2>按主题继续阅读</h2>
    </div>
    <a class="muted" href="${url('/topics/', '/')}">全部专题</a>
  </div>
  <div class="topics-grid">${topics.map((topic) => renderTopicCard(topic, reports.filter((report) => report.topic === topic.slug), '/')).join('')}</div>
</section>

<section class="section">
  <div class="section-head">
    <div>
      <div class="eyebrow">精选推荐</div>
      <h2>适合从这里开始</h2>
    </div>
  </div>
  <div class="cards">${featured.map((report) => renderReportCard(report, { currentPath: '/' })).join('')}</div>
</section>`;
}

function renderReportsIndex({ site, reports, topics }) {
  return `
<section class="page-head">
  <div class="eyebrow">全部报告</div>
  <h1>持续累积的研究目录</h1>
  <p>${site.description}</p>
</section>
<div class="filters">
  <a class="active" href="${url('/reports/', '/reports/')}">全部</a>
  ${topics.map((topic) => `<a href="${url(`/topics/${topic.slug}/`, '/reports/')}">${topic.name}</a>`).join('')}
</div>
<section class="cards">${reports.map((report) => renderReportCard(report, { currentPath: '/reports/' })).join('')}</section>`;
}

function renderTopicsIndex({ topics, reports }) {
  return `
<section class="page-head">
  <div class="eyebrow">专题</div>
  <h1>把零散判断放进清晰的主题里</h1>
  <p>专题页用于组织某一条研究主线下的报告、观察与延伸阅读。</p>
</section>
<section class="topics-grid">${topics.map((topic) => renderTopicCard(topic, reports.filter((report) => report.topic === topic.slug), '/topics/')).join('')}</section>`;
}

function renderTopicDetail({ topic, reports }) {
  return `
<section class="page-head">
  <div class="eyebrow">专题</div>
  <h1>${topic.name}</h1>
  <p>${topic.description}</p>
</section>
<div class="note"><p class="muted">当前专题共收录 ${reports.length} 篇报告。</p></div>
<section class="cards">${reports.map((report, index) => renderReportCard(report, { featured: index === 0, currentPath: `/topics/${topic.slug}/` })).join('')}</section>`;
}

function renderAbout({ site, reports, topics }) {
  return `
<section class="page-head">
  <div class="eyebrow">关于这个站</div>
  <h1>一个为研究报告而设计的轻发布壳</h1>
  <p>${site.name} 的目标不是做资讯门户，而是把关于 AI、产品与行业变化的判断，持续沉淀成一个结构清楚、链接稳定的公开研究站。</p>
</section>
<section class="about-grid">
  <section>
    <h3>站点在做什么</h3>
    <p class="muted">这里收录的内容以 AI、产品策略、智能体、Fintech 与 AI Coding 工具相关研究为主。每篇报告都尽量用清晰结构表达问题、判断和结论。</p>
    <p class="muted">当前版本采用单仓库结构：内容写入、统一构建、统一发布。这样可以避免反复新建项目，让研究真正沉淀成资产。</p>
  </section>
  <section>
    <h3>当前规模</h3>
    <div class="kpi-grid">
      <div class="kpi"><strong>${reports.length}</strong><span>报告数量</span></div>
      <div class="kpi"><strong>${topics.length}</strong><span>专题数量</span></div>
      <div class="kpi"><strong>手动</strong><span>内容入库方式</span></div>
      <div class="kpi"><strong>静态</strong><span>发布形态</span></div>
    </div>
  </section>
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
<section class="page-head">
  <div class="eyebrow">归档</div>
  <h1>按时间回看这些判断</h1>
  <p>归档页适合浏览一段时间内连续产出的报告与主题变化。</p>
</section>
${Array.from(groups.entries()).map(([year, entries]) => `
<section class="section">
  <div class="section-head"><h2>${year}</h2></div>
  <div class="archive-list">
    ${entries.map((report) => `<article class="archive-item"><div class="meta-row"><span class="meta-pill">${formatDate(report.publishedAt)}</span><span class="meta-pill">${report.type}</span></div><h3><a href="${url(`/reports/${report.slug}/`, '/archive/')}">${report.title}</a></h3><p class="muted">${report.summary}</p></article>`).join('')}
  </div>
</section>`).join('')}`;
}

function renderReportDetail({ report, reports }) {
  const related = reports.filter((item) => item.slug !== report.slug && (item.topic === report.topic || item.tags.some((tag) => report.tags.includes(tag)))).slice(0, 3);
  return `
<article class="article-wrap">
  <section class="article-shell">
    <header class="article-head">
      <div class="meta-row">
        <span class="kicker">${report.type}</span>
        <span class="meta-pill">${report.topicMeta.name}</span>
        <span class="meta-pill">${formatDate(report.publishedAt)}</span>
        <span class="meta-pill">${report.readTime}</span>
      </div>
      <h1>${report.title}</h1>
      <p class="article-summary">${report.summary}</p>
      <div class="meta-row">${report.tags.map((tag) => `<span class="tag">${tag}</span>`).join('')}</div>
    </header>
    <div class="article-body">${report.html}</div>
  </section>
  <aside class="article-aside">
    <section class="side-card">
      <h4>报告信息</h4>
      <ul>
        <li>发布时间：${formatDate(report.publishedAt)}</li>
        <li>最后更新：${formatDate(report.updatedAt)}</li>
        <li>专题：${report.topicMeta.name}</li>
        <li>阅读时长：${report.readTime}</li>
      </ul>
    </section>
    <section class="side-card">
      <h4>延伸阅读</h4>
      <ul>
        ${related.length ? related.map((item) => `<li><a href="${url(`/reports/${item.slug}/`, `/reports/${report.slug}/`)}">${item.title}</a></li>`).join('') : '<li>后续会继续补充。</li>'}
      </ul>
    </section>
  </aside>
</article>`;
}

function renderReportCard(report, { featured = false, currentPath = '/' } = {}) {
  return `<article class="card ${featured ? 'featured' : ''}">
    <div class="card-top">
      <span class="kicker">${report.type}</span>
      <span class="meta-pill">${report.topicMeta.name}</span>
      <span class="meta-pill">${formatDate(report.publishedAt)}</span>
    </div>
    <h3><a href="${url(`/reports/${report.slug}/`, currentPath)}">${report.title}</a></h3>
    <p>${report.summary}</p>
    <div class="meta-row">${report.tags.map((tag) => `<span class="tag">${tag}</span>`).join('')}</div>
    <div class="card-footer">
      <span>${report.readTime}</span>
      <a href="${url(`/reports/${report.slug}/`, currentPath)}">阅读全文 →</a>
    </div>
  </article>`;
}

function renderTopicCard(topic, reports, currentPath = '/') {
  return `<article class="topic-card">
    <div class="topic-meta">
      <span class="kicker">专题</span>
      <span class="meta-pill">${reports.length} 篇报告</span>
    </div>
    <h3><a href="${url(`/topics/${topic.slug}/`, currentPath)}">${topic.name}</a></h3>
    <p class="muted">${topic.description}</p>
    <div class="topic-footer">
      <span>${reports.slice(0, 2).map((report) => report.title).join(' · ') || '等待收录中'}</span>
      <a href="${url(`/topics/${topic.slug}/`, currentPath)}">进入专题 →</a>
    </div>
  </article>`;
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

