# 雾岸合唱团排练台（初始工程）

React 18 + Vite + TypeScript 前端，Node 22 + Express + TypeScript + SQLite（Node 内置 `node:sqlite`）后端。本目录是题目的**初始 workspace**：可独立启动，已有名单/日程/登录/导出与旧测试；重唱名册与排位接口需要按 `task/contract.md` 实现（初始没有）。

## 环境与安装

- Node.js 22 LTS（`node:sqlite` 需要 ≥22.13；本次实测 22.22.2）、npm 11。
- 无需外部账号、密钥、音频或外网服务。

```bash
npm ci
npm run db:reset     # 重建 data/wuan.db 并写入种子数据
npm test             # 旧 Vitest + Supertest 测试（登录/名单/日程/导出）
npm run typecheck
npm run build        # 类型检查（服务端）+ 前端构建到 dist/
```

`npm run seed:digest` 输出业务数据摘要（团员数、曲目数、旧排位数、排位数与 SHA-256 前 16 位摘要），用于复现性核对。

## 启动

```bash
npm run dev:server   # 默认端口 4000，可用 PORT 覆盖；启动时若库为空会自动种子
npm run dev:web      # Vite 开发服务器，端口 5173，可用 WUAN_WEB_PORT 覆盖
```

两个命令可独立启动。前端默认请求同源 `/api`；若前端与后端端口不同，把后端打印的地址赋给 `WUAN_API_TARGET` 后再启动 `dev:web`，Vite 仅代理 `/api`。仓库不内嵌任何主机地址字面量。

构建后执行 `npm run dev:server`（存在 `dist/index.html` 时 Express 同时托管前端与 `/api`，SPA 路由回退到 `index.html`）。

## 种子数据（合成）

- 4 个声部与音域（MIDI）：S 女高音 60–81、A 女低音 55–74、T 男高音 48–69、B 男低音 40–62。
- 24 名团员 `m-01`–`m-24`（每声部 6 人），字段 `id,name,part,rangeLow,rangeHigh`。
- 1 场音乐会 `c-1`，3 首曲目 `s-1`–`s-3` 及 `callStart/callEnd`，6 个排练时段 `r-1`–`r-6`。
- 7 个账号：`zhihui`（指挥）、`shengbu_s/a/t/b`（声部长）、`tuan_su`、`tuan_jiang`（团员）；演示密码 `wuan-demo-2026`（合成账密，仅本地演示）。
- `seed/legacy-roster.json`：旧系统按「主声部匹配」导出的 6 条旧排位（尚未入库）。

## 已有 API（旧接口，向后兼容）

- `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`；会话为 HttpOnly Cookie。
- `GET /api/health`（公开）。
- `GET /api/members?part=&q=` → `{members, total, filters}`；`GET /api/export/members.csv?part=&q=`。
- `GET /api/schedule?section=&from=&to=` → `{rehearsals, total, filters}`；`GET /api/export/schedule.csv?section=&from=&to=`。
- 其余 `/api/*` 均要求登录（未登录 401）。

## 目录

- `server/`：`config.ts`、`db.ts`（schema）、`auth.ts`（scrypt 口令 + 会话）、`app.ts`（路由与静态托管）、`index.ts`。
- `seed/`：`data.ts`（种子事实）、`legacy-roster.json`、`seed.ts`、`reset.ts`、`digest.ts`。
- `tests/`：旧 Vitest/Supertest 测试。
- `src/`：前端（`App.tsx` 路由、`auth.tsx` 会话上下文与守卫、`pages/` 登录/名单/日程、`styles.css`）。

## 本工程不做的事

- 初始不含重唱名册数据表、`/api/concerts/[id]/roster`、排位接口、候选计算、warning、审计与幂等；这些是任务要求实现的内容（见 `task/`）。
- 不接真实团员数据、人声、支付或外部服务。
