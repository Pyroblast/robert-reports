# Robert 的报告集合

一个面向 **AI 研究报告汇总** 的轻量静态站 MVP。

## 产品定位

把 AI 生成或整理的研究报告，快速归档、组织，并发布成可公开访问的个人研究站。

## 当前能力（MVP）

- 首页
- 报告列表页
- 报告详情页
- 专题页
- About 页
- 归档页
- 单仓库内容入库 + 本地构建静态页面

## 发布工作流

采用 **方式 A：手动半自动发布**。

1. 在 `src/content/reports/` 新建一篇 Markdown 报告。
2. 补齐 frontmatter：`title`、`slug`、`summary`、`publishedAt`、`tags`、`topic`、`type` 等。
3. 运行：

```bash
npm run build
```

4. 构建产物会输出到 `dist/`。
5. 将仓库推送到静态托管平台（例如 GitHub Pages / Vercel / Cloudflare Pages），即可获得公网链接。

## 本地预览

```bash
npm run build
npm run preview
```

然后访问 `http://localhost:4321`

## 目录结构

```txt
robert-reports/
├─ public/
│  ├─ assets/
│  └─ images/
├─ src/
│  ├─ content/
│  │  └─ reports/
│  └─ data/
├─ scripts/
│  └─ build.mjs
├─ dist/
├─ package.json
└─ README.md
```


## 新增报告模板

可直接复制：`src/content/templates/report-template.md`

发布前，将 `draft` 改成 `false`，并确认 `slug`、`topic`、`type` 已填写正确。

## basePath 配置

如果你把站点部署在子路径下（例如 GitHub Pages 的 `/robert-reports/`），请修改：

`src/data/site.json` 中的 `basePath` 字段，例如：

```json
"basePath": "/robert-reports"
```

## 设计参考

- Ulysses：聚焦写作、克制的单色主基调、内容优先。官方介绍强调“pleasant, focused writing experience”，其网站 redesign 也采用了以黑白灰为主、黄色点缀的方式。citeturn507774search0turn507774search12
- Typeless：大字号标题、简洁强对比的首屏表达、快速进入主题的产品叙事。citeturn507774search1
