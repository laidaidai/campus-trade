# Campus Trade 静态官网

面向高校二手交易平台的项目介绍页。纯 HTML / CSS / JS，零构建，可直接部署到 GitHub Pages。

## 本地预览

```bash
# 方式一：直接在浏览器打开
open index.html

# 方式二：起一个本地静态服务器（推荐，路径行为与 Pages 一致）
python3 -m http.server 8000
# 访问 http://localhost:8000
```

## 需要你替换的内容

以下四项是显式标注的占位/示例内容，替换为真实信息即可，无需改结构：

| 项目 | 位置 | 当前值 |
| --- | --- | --- |
| 项目名称 | `index.html` 的 `<title>`、导航 `.logo__text`、页脚 `.logo__text` | Campus Trade / 校园交易平台 |
| 项目简介 | `index.html` 的 `<meta name="description">`、`.hero__sub`、各 section 文案 | 面向高校场景的二手交易系统…… |
| 截图 | `assets/screenshots/`；`index.html` 中展示区 `<img>` 的 `src/alt` | 来自 `docs/screenshots/` 的演示截图 |
| 仓库地址 | `index.html` 中 GitHub 相关 `href`（导航按钮、首屏按钮、文档入口、页脚等）与终端 clone 命令 | `https://github.com/laidaidai/campus-trade` |

> 说明：`README.md` 在项目根目录仍存在于 HEAD 中，但工作区当前显示为删除状态。官网的文档入口直接指向仓库的 README 锚点（`...#readme`），不依赖本地文件。

替换截图时：把新图放进 `assets/screenshots/`，再改 `index.html` 里对应 `<img>` 的 `src` 与 `alt` 即可。

## 部署到 GitHub Pages

本仓库已包含 `.github/workflows/deploy-pages.yml`，采用 GitHub 官方 Pages 动作，无需构建步骤。

### 一次性配置（仓库设置）

1. 打开仓库 **Settings → Pages**。
2. `Build and deployment` 区域，**Source** 选择 **GitHub Actions**。
3. 保存后无需手动触发：每次 `main` 分支的 `site/` 或 workflow 文件发生变化，都会自动部署。

### 触发与查看

- 自动触发：push 到 `main` 且改动命中 `site/**` 或 `.github/workflows/deploy-pages.yml`。
- 手动触发：仓库 **Actions** 页选择 `Deploy static site to Pages` → **Run workflow**。
- 部署完成后，访问地址显示在 Actions 运行结果的 `Deploy to GitHub Pages` 步骤，形如 `https://<用户名>.github.io/campus-trade/`。

### 关键配置说明

- 站点根目录是 `site/`，workflow 里 `actions/upload-pages-artifact` 的 `path: site` 与之对应；如移动目录需同步修改。
- `site/.nojekyll` 阻止 Jekyll 处理，保证静态文件按原样发布（空文件即可，无需内容）。
- `permissions` 中的 `pages: write` 与 `id-token: write` 是官方 Pages 动作所需的最小权限，不要删除。
- `concurrency.group: pages` 保证同一时刻只有一个部署任务运行。
- 页面内所有资源均使用相对路径（`assets/...`），因此仓库级 Pages（带 `/campus-trade/` 子路径）与自定义域名都能正常工作。
- 若将来改用自定义域名，在 `site/` 下新增 `CNAME` 文件（仅一行域名），并在 Pages 设置里填写同一域名。

## 文件结构

```
site/
├── index.html              # 单页结构：首屏 / 核心功能 / 场景优势 / 展示 / 快速开始 / 收尾 / 页脚
├── .nojekyll               # 禁用 Jekyll 处理
├── assets/
│   ├── css/styles.css      # 产品同款 Airbnb 风格 token、动效样式、响应式、reduced-motion
│   ├── js/main.js          # 首屏入场、滚动显现、顶部进度、移动导航
│   └── screenshots/        # 演示截图资源
└── README.md               # 本说明
```

## 设计来源

- 视觉基调：沿用本项目产品前端的 Airbnb 设计系统（`frontend/src/assets/theme.css`）——纯白画布 `#FFFFFF`、墨黑 `#222222`、Rausch Red `#FF385C/#E00B41`、大圆角、三层柔和阴影、Cereal 字体栈。token 同名同值，方便与产品保持一致。
- 动效语言：克制的网页动效（原生 JS/CSS，无外部依赖）——首屏错峰淡入、滚动渐显、截图轻微上浮缩放、按钮/卡片 hover 微交互；全部在 `prefers-reduced-motion` 下降级为静态。
- 信息架构：开源项目官网常见结构（Hero + Features + Showcase + Quick Start + CTA），结合本项目 README 的真实定位与能力。
