# OpenClaw Multi-Tenant Telegram Bot

多租户 Telegram Bot，为每个用户提供独立的 OpenClaw AI Agent 工作空间。通过 OpenClaw Gateway API 路由消息，支持流式响应、Token 配额管理、管理员面板等完整功能。

## 架构

```
Telegram Users
    │
    ▼
┌──────────────────────────────────┐
│  Telegram Bot (Telegraf)         │
│  中间件: 用户初始化 / 封禁检查    │
└──────────────────────────────────┘
    │
    ├── 用户识别 (telegram_id)
    │
    ▼
┌──────────────────────────────────┐
│  Per-User 隔离层                  │
│  ┌────────┐ ┌────────┐ ┌──────┐ │
│  │User A  │ │User B  │ │ ...  │ │
│  │agent_id│ │agent_id│ │      │ │
│  │session │ │session │ │      │ │
│  │workspace││workspace│ │      │ │
│  └────────┘ └────────┘ └──────┘ │
└──────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────┐
│  OpenClaw Gateway                │
│  POST /v1/responses              │
│  Headers:                        │
│    x-openclaw-agent-id           │
│    x-openclaw-session-key        │
└──────────────────────────────────┘
```

**数据流：** 用户发消息 → Bot 中间件识别用户 → 构建 OpenResponses input → 通过 Gateway API 路由到对应 Agent → 流式/非流式返回结果 → 记录 Token 用量

## 特性

- **用户隔离** — 每个用户拥有独立的 OpenClaw Agent 和工作空间目录
- **流式响应** — 支持 SSE 流式传输，实时编辑消息展示 AI 回复
- **配额管理** — 多等级 Token 配额（free / basic / pro / vip / unlimited），每日 + 总量双重限制
- **速率限制** — 单用户并发 1 请求，10 条/分钟，60 条/小时
- **交互式菜单** — 用户和管理员均有完整的 inline keyboard 菜单导航
- **管理员面板** — 在 Telegram 中直接管理用户：查看统计、搜索用户、修改等级、增加配额、封禁/解封、广播通知、系统信息
- **多媒体支持** — 支持发送图片和文档（text/json/pdf/csv/markdown/html），AI 可直接分析
- **会话管理** — 新建会话（保留工作空间）或完全重置（清除所有数据）

## 快速开始

### 前置条件

- Node.js >= 18
- OpenClaw Gateway 已部署并运行
- OpenClaw CLI (`openclaw`) 已安装
- Telegram Bot Token（通过 [@BotFather](https://t.me/BotFather) 获取）

### 1. 克隆项目并安装依赖

```bash
git clone <repo-url> openclaw-telegram-multiuser
cd openclaw-telegram-multiuser
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
```

### 3. 运行设置脚本

```bash
npm run setup
```

### 4. 启动

```bash
# 前台运行
npm start

# 开发模式（自动重启）
npm run dev
```

## 使用 PM2 部署（推荐生产环境）

项目自带 `ecosystem.config.js`，支持 PM2 一键部署。

### 启动

```bash
npm run pm2:start
# 或直接
pm2 start ecosystem.config.js
```

### 常用 PM2 命令

```bash
# 查看状态
npm run pm2:status
# 或
pm2 status

# 查看日志（实时滚动）
npm run pm2:logs
# 或
pm2 logs openclaw-telegram-bot

# 重启
npm run pm2:restart

# 停止
npm run pm2:stop

# 查看详细信息
pm2 show openclaw-telegram-bot

# 查看资源监控
pm2 monit
```

### PM2 开机自启

```bash
# 生成启动脚本（按提示执行输出的命令）
pm2 startup

# 保存当前进程列表
pm2 save
```

### PM2 注意事项

- PM2 环境下 `PATH` 可能不完整，务必在 `.env` 中配置 `OPENCLAW_BIN` 为绝对路径
- `ecosystem.config.js` 已配置：自动重启、最大重启 20 次、内存上限 300MB、5 秒重启延迟
- 日志文件：`data/pm2-out.log`（标准输出）和 `data/pm2-error.log`（错误输出）

## 环境变量说明

| 变量 | 说明 | 必填 | 默认值 |
|------|------|:----:|--------|
| `BOT_TOKEN` | Telegram Bot Token | ✅ | — |
| `OPENCLAW_GATEWAY_URL` | OpenClaw Gateway 地址 | ❌ | `http://localhost:18789` |
| `OPENCLAW_GATEWAY_TOKEN` | Gateway 认证 Token | ❌ | 空 |
| `OPENCLAW_BIN` | OpenClaw CLI 二进制路径 | ❌ | `openclaw`（从 PATH 查找） |
| `WORKSPACE_BASE` | 用户工作空间根目录 | ❌ | `~/.openclaw/multiuser-workspaces` |
| `DB_PATH` | SQLite 数据库路径 | ❌ | `./data/multiuser.db` |
| `ADMIN_IDS` | 管理员 Telegram ID（逗号分隔） | ❌ | 空 |
| `ENABLE_STREAMING` | 是否启用流式传输 | ❌ | `true` |

## 用户命令

| 命令 | 说明 |
|------|------|
| `/start` | 主菜单（inline keyboard 导航） |
| `/menu` | 重新显示主菜单 |
| `/status` | 查看状态、配额、工作空间信息 |
| `/skills` | 查看和管理已安装技能 |
| `/newsession` | 新建会话（保留工作空间，仅切换对话上下文） |
| `/reset` | 重置工作空间（清除所有数据，需确认） |
| `/help` | 帮助信息 |

用户也可以通过 `/start` 弹出的 inline keyboard 菜单进行所有操作。直接发送文本、图片或文档即可开始与 AI 对话。

### 新建会话 vs 重置

| 操作 | 对话上下文 | 工作空间 | 对话历史(DB) | 已安装技能 |
|------|:----------:|:--------:|:------------:|:----------:|
| `/newsession` | 重置 | 保留 | 保留 | 保留 |
| `/reset` | 重置 | 删除 | 清除 | 删除 |

## 管理员功能

在 `.env` 中配置 `ADMIN_IDS` 后，管理员在 Telegram 中输入 `/admin` 即可进入管理面板。

### 管理面板菜单

| 功能 | 说明 |
|------|------|
| 📊 统计概览 | 用户总数、活跃数、消息数、Token 消耗 |
| 👥 用户列表 | 分页浏览所有用户，点击进入详情 |
| 🔍 搜索用户 | 按 ID 或 @用户名搜索 |
| 📢 全员广播 | 向所有未封禁用户发送通知 |
| 🖥️ 系统信息 | 运行时间、Node 版本、数据库大小、Gateway 状态 |

### 用户详情操作

进入用户详情页后，管理员可以：

- **增加配额** — 为用户充值 Token
- **修改等级** — 在 free / basic / pro / vip / unlimited 间切换
- **封禁/解封** — 封禁后用户无法使用 Bot
- **重置工作空间** — 清除用户全部数据
- **删除用户** — 从系统中完全移除（含 Agent 和工作空间）

### 快捷文本命令（向下兼容）

管理员也可直接使用文本命令：

```
/admin_quota <user_id> <amount>  — 增加配额
/admin_ban <user_id>             — 封禁/解封
/admin_info <user_id>            — 查看用户详情
```

### CLI 管理工具

```bash
npm run admin
```

提供交互式命令行界面，支持列出用户、查看详情、修改配额/等级、封禁、重置、删除等操作。

## Token 配额等级

| 等级 | 每日限额 | 总限额 |
|------|:--------:|:------:|
| free | 100K | 100K |
| basic | 500K | 500K |
| pro | 2M | 2M |
| vip | 10M | 10M |
| unlimited | 无限 | 无限 |

新用户默认为 `free` 等级。管理员可通过 Telegram 管理面板或 CLI 工具升级等级。每日配额在 UTC 0 点自动重置。

## 项目结构

```
openclaw-telegram-multiuser/
├── server/
│   ├── index.js              # 主入口：Bot 实例、中间件、命令注册、消息路由
│   ├── menuHandler.js        # 用户菜单：inline keyboard 导航和回调处理
│   ├── adminHandler.js       # 管理员面板：统计/用户列表/搜索/广播/等级/配额
│   ├── pendingActions.js     # 多步操作状态机（管理员输入收集）
│   ├── database.js           # SQLite 数据库：表结构、CRUD、统计查询
│   ├── tokenQuotaManager.js  # Token 配额：等级配置、消耗、检查、重置
│   ├── workspaceManager.js   # 工作空间：路径管理、信息查询、重置/删除
│   ├── openclawClient.js     # OpenClaw Gateway HTTP 客户端（同步 + SSE 流）
│   ├── openclawConfig.js     # OpenClaw 配置文件读写（openclaw.json）
│   ├── agentManager.js       # Agent 生命周期：创建/删除 OpenClaw Agent
│   ├── streamHandler.js      # SSE 流处理：渐进式编辑 Telegram 消息
│   └── rateLimiter.js        # 速率限制：并发、分钟、小时级控制
├── scripts/
│   ├── setup.js              # 初始化脚本：创建目录、初始化数据库
│   ├── admin.js              # CLI 管理工具：交互式用户管理
│   └── diagnose-env.js       # 环境诊断：检查 env、openclaw 路径和版本
├── data/
│   ├── multiuser.db          # SQLite 数据库（运行时生成）
│   └── config.json           # 默认配置（setup 生成）
├── ecosystem.config.js       # PM2 部署配置
├── .env.example              # 环境变量模板
├── package.json
└── README.md
```

## 环境诊断

遇到问题时，运行诊断脚本检查环境：

```bash
node scripts/diagnose-env.js
```

会检查：环境变量是否完整、`openclaw` 命令是否可用、版本信息、Agent 列表等。

## 技术栈

- **Runtime:** Node.js
- **Telegram SDK:** [Telegraf](https://github.com/telegraf/telegraf) v4
- **Database:** SQLite (better-sqlite3)，WAL 模式
- **HTTP Client:** Axios（支持 SSE responseType: stream）
- **AI Backend:** OpenClaw Gateway — OpenResponses 兼容 API
- **Process Manager:** PM2

## License

MIT
