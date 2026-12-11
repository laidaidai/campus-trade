# Campus Trade · 校园交易平台

面向高校场景的二手交易系统，覆盖商品发布、搜索、订单交易、即时通讯、评价、纠纷处理与后台运营。

前端使用 Vue 3 + Vite，后端使用 Express + TypeScript，数据存储于 MySQL，实时消息基于 Socket.IO。生产环境由后端单端口托管前端构建产物，部署时无需额外启动前端服务。

`Vue 3.5` · `Vite 7` · `Express 4` · `TypeScript` · `MySQL 8` · `Socket.IO`

---

## 目录

- [界面预览](#界面预览)
- [功能概览](#功能概览)
- [技术栈](#技术栈)
- [系统架构](#系统架构)
- [项目结构](#项目结构)
- [快速开始](#快速开始)
- [环境变量](#环境变量)
- [数据库初始化](#数据库初始化)
- [演示账号与角色](#演示账号与角色)
- [常用命令](#常用命令)
- [生产部署](#生产部署)
- [API 模块](#api-模块)
- [安全说明](#安全说明)
- [常见问题](#常见问题)
- [许可证](#许可证)

---

## 界面预览

以下截图来自本地演示环境，覆盖买家浏览、商品详情、站内互动、卖家发布与后台运营治理等核心场景。

<p align="center">
  <img src="docs/screenshots/01-home-listing.jpg" alt="Campus Trade 首页" width="420" />
  <img src="docs/screenshots/03-product-grid.jpg" alt="商品网格" width="420" />
</p>
<p align="center"><sub>首页：品牌主张、搜索入口与商品橱窗</sub>　　<sub>商品网格：分类浏览与在售卡片</sub></p>

<p align="center">
  <img src="docs/screenshots/02-product-detail.jpg" alt="商品详情页" width="420" />
  <img src="docs/screenshots/07-user-homepage.jpg" alt="卖家主页" width="420" />
</p>
<p align="center"><sub>商品详情：价格、成色、卖家与交易入口</sub>　　<sub>卖家主页：在售商品与评分</sub></p>

<p align="center">
  <img src="docs/screenshots/14-messages.jpg" alt="站内私信" width="420" />
  <img src="docs/screenshots/15-favorites.jpg" alt="我的收藏" width="420" />
</p>
<p align="center"><sub>站内私信：买家与卖家实时沟通</sub>　　<sub>我的收藏：心仪商品集中管理</sub></p>

<p align="center">
  <img src="docs/screenshots/05-publish.jpg" alt="发布闲置页" width="420" />
  <img src="docs/screenshots/08-admin-dashboard.jpg" alt="管理后台工作台" width="420" />
</p>
<p align="center"><sub>发布闲置：图片、描述、定价与分类</sub>　　<sub>管理后台：交易、用户、商品与趋势概览</sub></p>

<p align="center">
  <img src="docs/screenshots/13-admin-disputes.jpg" alt="纠纷处理" width="420" />
  <img src="docs/screenshots/17-admin-feedback.jpg" alt="用户反馈" width="420" />
</p>
<p align="center"><sub>纠纷处理：一单一纠纷与裁决进度</sub>　　<sub>用户反馈：沟通工单跟踪与回复</sub></p>

> 其余页面截图（搜索、个人中心、卖家主页、用户 / 商品 / 订单 / 评价管理等）见 `docs/screenshots/` 目录。

---

## 功能概览

### 用户与账户

- 注册、登录、退出登录
- 邮箱验证码、图形验证码
- 找回密码
- 个人资料、头像、手机号绑定
- 收货地址管理
- 未绑定手机号的合规提醒与注销巡检

### 商品与浏览

- 商品发布、编辑、下架、删除
- 商品分类、关键词搜索、筛选与排序
- 商品详情、卖家主页
- 收藏、浏览历史
- 图片上传与压缩，单文件限制 10 MB

### 交易与售后

- 创建订单、订单状态流转
- 买家取消、卖家确认、完成交易
- 评价与评分
- 退款/退货联动订单与商品状态
- 纠纷发起、举证图片、纠纷会话
- 订单备注与后台处理记录

### 消息与通知

- 基于 Socket.IO 的实时会话
- 会话列表、未读消息
- 文字与图片消息：图片先上传到站内 `/uploads`，消息体只存相对路径，气泡内点开可看大图；会话列表把图片消息显示为「[图片]」
- 系统通知、已读状态
- 后台定向消息

### 管理后台

- 仪表盘与运营数据
- 用户、商品、订单、评价管理
- 纠纷处理、分类管理
- 文件、日志、通知、消息管理
- AI 助手运行时配置
- 基于角色的后台权限控制
- 视觉遵循 animal-island-ui（羊皮纸底 + 大地棕文字 + 薄荷主色），样式入口唯一：`frontend/src/views/admin/admin-skin.css`（结构 → 纸感 → 玻璃 → 岛屿皮肤四段按序合并，顺序即优先级，不再新开皮肤文件）
- 表单控件统一走 `frontend/src/components/admin/` 的 `AdminButton / AdminInput / AdminSelect / AdminCheckbox`（单根原生节点 + `$attrs` 透传，外观仍由皮肤类决定）；图表符号（勾选、星级、指向）统一由 `components/island/island-icons.js` 的 SVG 图标渲染，不用 ✓ ★ → 字符

### AI 助手

- 兼容 OpenAI 接口的模型接入
- 工具调用与多轮对话
- 输入护栏与输出限制
- 后台可配置模型、超时、上下文与工具轮数

---

## 技术栈

### 前端

| 类别 | 技术 |
| --- | --- |
| 框架 | Vue 3 |
| 构建 | Vite 7 |
| 路由 | Vue Router 4 |
| 状态管理 | Pinia |
| UI | 自建岛屿组件（`components/admin`、`components/island`）+ 手写 SVG 图标集 |
| 请求 | Axios |
| 实时通信 | Socket.IO Client |
| 内容渲染 | marked、DOMPurify |

### 后端

| 类别 | 技术 |
| --- | --- |
| 运行时 | Node.js 20+ |
| 框架 | Express 4 |
| 语言 | TypeScript |
| 数据库 | MySQL 8、mysql2 |
| 认证 | JWT |
| 密码 | bcryptjs |
| 实时通信 | Socket.IO |
| 文件上传 | Multer |
| 邮件 | Nodemailer |
| 安全中间件 | Helmet、CORS、express-rate-limit |

### 部署

- Linux / macOS
- Node.js 20.19+ 或 22.12+
- MySQL 8+
- PM2（可选，推荐生产使用）
- Nginx（可选，用于 HTTPS 和域名反向代理）

项目不依赖 Docker，当前仓库不包含 Dockerfile 或 docker-compose 配置。

---

## 系统架构

```mermaid
flowchart LR
  Browser[Vue 3 SPA] -->|REST /api| API[Express API]
  Browser <-->|WebSocket| Socket[Socket.IO]
  API --> DB[(MySQL 8)]
  API --> Uploads[(backend/uploads)]
  API --> SMTP[(SMTP)]
  API --> AI[(OpenAI-compatible API)]
```

生产模式下，`frontend/dist` 由 Express 直接托管，浏览器访问同一个端口即可完成页面加载、API 请求、上传文件访问和 WebSocket 连接。

开发模式下：

- 后端：`http://localhost:3000`
- 前端 Vite：`http://localhost:5199`
- Vite 将 `/api`、`/uploads`、`/socket.io` 代理到后端

---

## 项目结构

```text
campus-trade/
├── backend/
│   ├── src/
│   │   ├── config/          # 数据库、Socket.IO、AI、Schema 补齐
│   │   ├── controllers/     # 请求处理
│   │   ├── middleware/      # 认证、上传、限流
│   │   ├── models/          # 数据访问
│   │   ├── routes/          # REST 路由
│   │   ├── services/        # AI、手机号合规、系统通知
│   │   ├── utils/           # 邮件、验证码、清理任务
│   │   ├── app.ts           # Express 应用
│   │   └── server.ts        # 服务入口
│   ├── database/
│   │   ├── schema.template.sql   # 纯表结构模板
│   │   ├── seed.demo.sql        # 演示卖家与在售商品
│   │   └── seed.full-demo.sql    # 全功能演示数据（买家/订单/评价/私信/纠纷等）
│   ├── uploads/
│   │   ├── avatars/         # 卖家 preset-* 与买家 buyer-* 头像
│   │   ├── products/        # 商品实拍图（seed-*）
│   │   ├── evidence/        # 交易 / 纠纷凭证图
│   │   ├── messages/         # 会话图片消息
│   │   └── incoming/        # 上传临时目录
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── api/             # Axios 接口封装
│   │   ├── components/      # 通用组件（admin/ 后台封装、island/ 图标集）
│   │   ├── composables/     # 组合式逻辑
│   │   ├── router/          # 路由与守卫
│   │   ├── stores/          # Pinia 状态
│   │   ├── utils/           # 工具函数
│   │   └── views/           # 页面与后台视图
│   └── vite.config.js
├── docs/
│   └── screenshots/         # README 界面截图
├── deploy.sh                # 一键构建与部署脚本
├── package.json             # 根级开发脚本
├── README.md
└── LICENSE
```

以下目录/文件属于本地运行时数据，已被 `.gitignore` 忽略：

- `backend/.env`
- `backend/uploads/*`（演示图和预设头像除外）
- `frontend/dist/`
- `backend/dist/`
- `node_modules/`
- `data/`

---

## 快速开始

### 1. 环境要求

- Node.js `20.19+` 或 `22.12+`
- npm `10+`
- MySQL `8.0+`

### 2. 克隆并安装依赖

```bash
git clone git@github.com:laidaidai/campus-trade.git
cd campus-trade

npm install
npm --prefix backend install
npm --prefix frontend install
```

### 3. 配置环境变量

```bash
cp backend/.env.example backend/.env
```

编辑 `backend/.env`，至少填写：

```env
NODE_ENV=development
PORT=3000
FRONTEND_URL=http://localhost:5199
ALLOWED_ORIGINS=http://localhost:5199,http://localhost:3000

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_database_password
DB_NAME=campus_trade

JWT_SECRET=replace_with_a_random_secret_at_least_32_chars

SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_USER=your_email@qq.com
SMTP_PASS=your_smtp_authorization_code
```

如果不需要邮箱验证码，可将 `REQUIRE_EMAIL_VERIFICATION` 设为 `false`；此时 SMTP 可以留空，但注册验证、找回密码等依赖邮件的功能将不可用。

### 4. 初始化数据库

创建数据库并导入表结构：

```bash
mysql -uroot -p -e "CREATE DATABASE campus_trade CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
mysql -uroot -p campus_trade < backend/database/schema.template.sql
mysql -uroot -p campus_trade < backend/database/seed.demo.sql
mysql -uroot -p campus_trade < backend/database/seed.full-demo.sql
```

> `schema.template.sql` 会重建同名表，仅适用于全新数据库。已有数据的数据库不要直接执行。

### 5. 启动开发环境

```bash
npm run dev
```

该命令会先启动后端并等待 `/health` 通过，再启动前端，避免前端在启动瞬间请求到尚未监听的 3000 端口。若前后端已经在运行，脚本会直接退出，避免重复启动。

启动后访问：

- 前端：`http://localhost:5199`
- 后端健康检查：`http://localhost:3000/health`
- 管理后台：`http://localhost:5199/admin`

---

## 环境变量

### 核心配置

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | 是 | `development` / `production` |
| `PORT` | 是 | 后端端口，默认 `3000` |
| `BASE_URL` | 否 | 后端公开地址 |
| `FRONTEND_URL` | 是 | 前端地址，用于邮件链接与跳转 |
| `ALLOWED_ORIGINS` | 是 | CORS 白名单，多个地址用逗号分隔 |
| `DB_HOST` | 是 | MySQL 主机 |
| `DB_PORT` | 是 | MySQL 端口 |
| `DB_USER` | 是 | MySQL 用户 |
| `DB_PASSWORD` | 是 | MySQL 密码 |
| `DB_NAME` | 是 | 数据库名 |
| `JWT_SECRET` | 是 | JWT 签名密钥，至少 32 位随机字符串 |

### 邮件与验证

| 变量 | 说明 |
| --- | --- |
| `SMTP_HOST` | SMTP 服务器 |
| `SMTP_PORT` | SMTP 端口，常用 `465` / `587` |
| `SMTP_USER` | SMTP 用户名 |
| `SMTP_PASS` | SMTP 授权码 |
| `REQUIRE_EMAIL_VERIFICATION` | 是否强制邮箱验证 |

### AI 助手（可选）

| 变量 | 说明 |
| --- | --- |
| `AI_API_KEY` | OpenAI 兼容接口密钥 |
| `AI_BASE_URL` | 接口基础地址 |
| `AI_MODEL` | 模型名称 |
| `AI_TIMEOUT_MS` | 请求超时 |
| `AI_MAX_HISTORY` | 最大历史消息数 |
| `AI_MAX_TOKENS` | 最大输出 token |
| `AI_MAX_TOOL_ROUNDS` | 最大工具调用轮数 |

### 风控与部署（可选）

| 变量 | 说明 |
| --- | --- |
| `TRUST_PROXY` | 反向代理层数，Nginx 部署时通常设为 `1` |
| `RATE_LIMIT_DISABLED` | 本地调试时可临时关闭限流，生产禁止开启 |
| `MAX_ACCOUNTS_PER_IP_24H` | 单 IP 24 小时注册上限 |
| `MAX_ACCOUNTS_PER_DEVICE_7D` | 单设备 7 天注册上限 |
| `PHONE_GRACE_DAYS` | 未绑定手机号的提醒/注销宽限期 |

前端可选变量：

| 变量 | 说明 |
| --- | --- |
| `VITE_API_URL` | API 前缀，默认 `/api` |
| `VITE_BASE_URL` | 前端公开地址 |

---

## 数据库初始化

### 表结构模板

`backend/database/schema.template.sql`：

- 由 `mysqldump --no-data` 生成
- 只包含表结构，不包含用户、商品、密码或任何真实数据
- 适合初始化全新环境
- 会重建同名表，执行前确认目标库

### 演示数据

种子脚本按顺序执行，均为幂等可重复执行：

1. `backend/database/seed.demo.sql`：8 个预设角色演示卖家、11 件贴近校园二手场景的演示商品（带本地展示图，位于 `backend/uploads/products/seed-*.jpg`）、演示用分类。
2. `backend/database/seed.full-demo.sql`：在前者基础上补齐覆盖各业务模块的展示数据——演示买家、收货地址、多状态订单、双向评价、站内私信、收藏、浏览历史、交易凭证、纠纷线程与信用记录、反馈工单。

演示图片统一存放于 `backend/uploads/`：`avatars/`（人物头像）、`products/`（商品实拍图）、`evidence/`（交易 / 纠纷凭证）、`messages/`（会话图片）。

所有演示账号使用 `.invalid` 邮箱，手机号统一为 `1380000xxxx` 占位号（非真实号码），不含真实个人身份信息；带上手机号是为了让演示卖家不被「未绑手机号」巡检自动注销，保证前台长期有在售商品。

### 手动清理演示数据

重新执行对应种子脚本即可重置演示数据；如需彻底移除演示账号及其关联业务数据，按子表先删的顺序：

```sql
-- 先删业务子表（按演示买家 / 卖家隔离），再删演示用户
DELETE FROM feedback_messages WHERE ticket_id IN (SELECT id FROM feedback_tickets WHERE contact_email LIKE 'b_%@example.invalid');
DELETE FROM feedback_tickets WHERE contact_email LIKE 'b_%@example.invalid';
DELETE FROM order_dispute_messages WHERE dispute_id IN (SELECT id FROM order_disputes);
DELETE FROM order_disputes;
DELETE FROM user_trust_events;
DELETE FROM order_evidence;
DELETE FROM reviews;
DELETE FROM messages;
DELETE FROM conversations;
DELETE FROM favorites;
DELETE FROM view_history;
DELETE FROM user_addresses;
DELETE FROM orders;
DELETE FROM products WHERE seller_id IN (SELECT id FROM users WHERE email LIKE '%@example.invalid');
DELETE FROM users WHERE email LIKE '%@example.invalid';
```

---

## 演示账号与角色

仅适用于执行过 `seed.demo.sql` 的全新演示库。生产环境请删除或重置这些账号。

| 账号 | 角色 | 说明 |
| --- | --- | --- |
| `admin` | `super_admin` | 可进入后台，并可管理管理员角色 |
| `admin_demo` | `admin` | 可进入后台，不能授予/撤销管理员 |
| `demo_seller` | `user` | 演示商品卖家 |
| 顾星野、林知夏、周予安、陈屿、苏晚、沈亦舟、江小满、许一诺 | `user` | 预设角色用户 |

演示密码统一为：

```text
Demo@123456
```

首次登录后请立即修改密码；生产环境不要保留演示账号。

### 角色权限

| 角色 | 权限 |
| --- | --- |
| `user` | 普通用户功能 |
| `admin` | 管理后台除角色管理外的功能 |
| `super_admin` | 管理后台全部功能，包含管理员角色授予/撤销 |

`moderator`（版主）是早期预留的枚举值，已下线：后台不再提供该角色选项，接口只接受 `user` / `admin`；库里若存在历史 `moderator` 账号，管理员把它改回普通用户即可。

后台入口：`/admin`

---

## 常用命令

### 根目录

```bash
npm run dev            # 先等后端健康检查通过，再启动前端
npm run dev:backend    # 只启动后端
npm run dev:frontend   # 只启动前端（5199）
npm run build          # 构建前端
npm run build:backend  # 构建后端
```

### 后端

```bash
cd backend

npm run dev     # nodemon + ts-node
npm run build   # TypeScript 编译到 dist/
npm start       # 运行 dist/server.js
```

### 前端

```bash
cd frontend

npm run dev     # Vite 开发服务器
npm run build   # 生产构建到 dist/
npm run preview # 预览构建产物
```

---

## 生产部署

### 一键部署

前置条件：

- Node.js 20+
- MySQL 8+
- 已创建数据库并完成初始化
- 已配置 `backend/.env`

```bash
chmod +x deploy.sh
./deploy.sh
```

脚本执行流程：

1. 检查 Node.js 与 `.env`
2. 安装前后端依赖
3. 构建 `backend/dist` 与 `frontend/dist`
4. 创建上传目录
5. 优先使用 PM2 启动；未安装 PM2 时使用 nohup
6. 请求 `/health` 做健康检查

默认单端口运行：

```text
http://服务器IP:3000
```

前端页面、API、上传文件和 WebSocket 都由该端口提供。

### 常用部署命令

```bash
./deploy.sh --help          # 查看帮助
./deploy.sh --skip-install  # 跳过依赖安装，直接构建并重启
CONFIRM_DB_INIT=YES ./deploy.sh --init-db  # 仅全新数据库，会重建表
```

### PM2

推荐生产环境安装 PM2：

```bash
npm install -g pm2
./deploy.sh

pm2 status
pm2 logs campus-trade
pm2 restart campus-trade
pm2 save
```

### Nginx 反向代理（可选）

```nginx
server {
    listen 80;
    server_name example.com;

    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket.io/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }
}
```

使用 Nginx 后，将 `backend/.env` 中的 `TRUST_PROXY` 设为 `1`，并把 `ALLOWED_ORIGINS`、`FRONTEND_URL` 改为实际域名。

---

## API 模块

所有接口统一以 `/api` 为前缀。

| 模块 | 路径 | 说明 |
| --- | --- | --- |
| 认证 | `/api/auth` | 验证码、注册、找回密码 |
| 用户 | `/api/users` | 登录、资料、头像、手机号 |
| 商品 | `/api/products` | 列表、详情、发布、编辑、删除 |
| 分类 | `/api/categories` | 分类查询与管理 |
| 订单 | `/api/orders` | 下单、状态流转、评价、纠纷 |
| 消息 | `/api/messages` | 会话与消息 |
| 收藏 | `/api/favorites` | 收藏列表与操作 |
| 浏览历史 | `/api/view-history` | 浏览记录 |
| 地址 | `/api/addresses` | 收货地址 |
| 上传 | `/api/upload` | 图片上传 |
| AI | `/api/ai` | AI 助手与会话 |
| 后台 | `/api/admin` | 管理后台接口 |
| 健康检查 | `/health` | 服务状态 |

后台接口统一经过 `authenticateToken` 与 `requireAdmin`；角色授予/撤销额外经过 `requireSuperAdmin`。

---

## 安全说明

### 交易资金模式

平台定位为**校园二手交易的信息中介与证据留存工具，不托管资金、不提供担保支付、不承诺代为追回款项**。交易双方自行约定面交或邮寄，建议同校面交、先验货后付款，拒绝任何提前转账、押金或私下诱导付款。下单前买家必须勾选线下交易风险提示，确认记录写入 `orders.risk_ack_at`。

订单详情提供「交易凭证」区，双方可上传转账截图、面交照片等图片（每单最多 6 张，**只增不删**），上传人与时间全程留痕；发起纠纷时自动关联全部凭证。需要线下向学校保卫处或警方举证时，可在订单详情导出证据包 PDF（含订单信息、双方用户名、时间线、聊天摘要、全部凭证与裁决书）。**证据包仅用于线下维权举证，不代表平台承诺追回资金。**

### 纠纷裁决与信用规则

- 订单发生争议可由买卖双方申请平台介入（一单一纠纷），双方可补充举证，发起人可撤销。管理员依据凭证作出裁决并写明处理结果；裁决后进入 7 天申诉期，期满无异议自动结案，防止对方失联造成死锁。
- 纠纷未结期间：关联商品冻结不可再下单、订单不可确认完成、涉事账号暂缓注销；商品页与卖家主页仅公示纠纷状态、裁决摘要与近 180 天已裁决纠纷数，**不公开纠纷线程原文、凭证图片与对方身份**。
- 信用等级（`normal` / `warned` / `restricted` / `dishonest`）由裁决履行情况派生：裁决义务超期未履行会降级，履行确认或申诉复核通过可回升；`warned` 满 90 天无新纠纷自动恢复正常。管理员手动调整必须填写 5–500 字理由，所有升降级均写入 `user_trust_events` 留痕。账号封禁与信用等级相互独立。
- 阈值（申诉期、履行期、降级次数、恢复周期、双向确认超时）均通过后台安全设置可配。
- 商品处置分两条互不干扰的线：`status`（在售/预留/已售/已下架）由交易流程与「下架」决定；`admin_hidden`（违规隐藏）只控制对外可见性，已售、预留中的商品也能隐藏。被隐藏商品从首页、搜索、收藏、足迹与公开详情中消失，但保留交易态、订单、纠纷与交易凭证，卖家可在「我的发布」看到「已隐藏」标识与原因，卖家本人与管理员仍可预览详情；取消隐藏可逆，两种情况都写操作日志并给卖家发系统消息。被隐藏期间卖家可以继续修改标题、描述与价格，但不能改交易状态（改回在售、标记已售都会被拒绝），改完后由管理员复核取消隐藏。
- 类目支持「停用」而非只能删除：停用后该类目不再出现在发布页与前台分类筛选，存量商品保留类目字符串继续展示，`/api/categories` 只返回启用项；后台列表按 `available_count` 提示停用影响。发布与编辑接口按库里校验类目，停用类目发不出去；老商品保持原类目可以继续编辑其他字段，改选类目时必须是启用中的类目。
- 删除上传文件前会检查商品图片、用户头像、交易凭证、纠纷材料与信用申诉附件的引用，仍被引用时拒绝删除（图片内容是证据链的一部分，物理删除不可撤销）。
- 账号「注销」为软状态（`users.status = 'deactivated'`），不是删除：管理员可在「用户管理 → 已注销筛选 → 恢复账号」把账号恢复为正常，恢复后重新计算手机号宽限期并补发登录通知。注销与恢复是双向的连带关系：注销时名下在售商品打上 `removed_by_deactivation` 标记并置 `removed`，恢复账号时带这一标记的商品一次性还原为在售，不需要用户重新发布；管理员手动下架、违规隐藏的商品不带该标记，恢复账号不会把它们一起放出来（手动处置优先）。恢复若仍未绑定手机号，宽限期重新计时，逾期会再次自动注销并下架商品。注销与恢复均写操作日志。

### 账号与系统安全

- 密码使用 bcrypt 哈希存储，不保存明文
- 认证使用 JWT；生产环境必须更换强随机 `JWT_SECRET`
- 使用 Helmet、CORS 白名单、全局限流和写操作限流
- 上传文件限制为 10 MB，并校验文件类型；相同内容的图片只存一份：先按哈希命名匹配，匹配不到再按文件内容比对（同尺寸文件才算哈希，结果带缓存），因此种子图、早期随机命名的图片也能命中去重，不会重复落盘
- `.env`、`data/`、用户上传图片和构建产物均不进入版本库
- 数据库模板不包含任何真实用户数据
- 演示账号仅用于本地演示，上线前必须删除或重置

注册即表示已阅读并同意注册页「用户协议」中的平台定位、纠纷裁决效力、信用公示规则与隐私边界说明。

生产检查清单：

- [ ] 修改数据库密码与 `JWT_SECRET`
- [ ] 配置真实 SMTP，关闭不必要的测试开关
- [ ] 设置 `ALLOWED_ORIGINS` 与 `FRONTEND_URL`
- [ ] 使用 HTTPS
- [ ] 删除演示账号
- [ ] 配置数据库与 `backend/uploads` 的定期备份
- [ ] 限制服务器防火墙端口，仅暴露 80/443

---

## 常见问题

### 后端启动报 `EADDRINUSE: address already in use 0.0.0.0:3000`

3000 端口已被其他进程占用。查看并停止占用进程：

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
kill <PID>
```

或临时换端口启动：

```bash
PORT=3100 npm --prefix backend run dev
```

### 数据库连接失败

检查：

- MySQL 是否已启动
- `DB_HOST`、`DB_PORT`、`DB_USER`、`DB_PASSWORD`、`DB_NAME` 是否正确
- 数据库是否已创建
- 用户是否有远程连接权限

### 刷新前端页面返回 404

生产环境需要先构建前端：

```bash
npm --prefix frontend run build
```

并确认 `frontend/dist/index.html` 存在。后端检测到该文件后会自动托管前端并处理 SPA 路由回退。

### 上传图片返回 404

确认目录存在且进程有写权限：

```bash
mkdir -p backend/uploads/{avatars,incoming,products,demo/products}
```

### 进入 `/admin` 被拒绝

确认当前账号的 `users.role` 为 `admin` 或 `super_admin`。`moderator` 当前不开放后台入口。

---

## 许可证

本项目使用 MIT License，详见 [LICENSE](./LICENSE)。
