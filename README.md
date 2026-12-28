# 雾岸合唱团 · 重唱排位与旧口径保留（React + Node · 需求变更题包）

「雾岸合唱团」是原创虚构的社区合唱团。本仓库是 ClawHunt 订单 21470 的完整交付：从三轮需求变更（R1 → R2 → R3）到初始工程、参考解、独立 verifier、来源授权与真实运行证据。一题一件，全部内容都在本仓库内。

> 当前唯一生效的规则来自 R3（叠加 R2 授权口径与 R1 保留约束）。R1、R2 原文保留在 `task/r1-original.md`、`task/r2-original.md`，冲突判定见 `task/changes-summary.md` 与 `task/contract.md`。

## 交付包地图

| 目录 | 内容 | 入口 |
| --- | --- | --- |
| `task/` | 三轮原文、取代关系、生效契约、验收标准（AC1–AC5） | `task/README.md` → `task/contract.md` |
| `workspace/wuan_choir/` | 初始工程：Node 22 + Express + TypeScript + SQLite 后端，React 18 + Vite + TypeScript 前端；已有登录、`/api/members`、`/api/schedule`、CSV 导出与旧 Vitest/Supertest 测试；尚无重唱名册与排位接口 | `workspace/wuan_choir/README.md` |
| `solution/` | 参考成品：相对初始工程的新增/修改文件覆盖层、统一的 `solution.patch` 与启动说明 | `solution/README.md` |
| `verifier/` | 独立 verifier：Vitest + Supertest 的 API 测试、Playwright 的页面测试、并发跨进程测试与变异对照 | `verifier/README.md` |
| `provenance/` | 逐文件来源、许可证、AI 训练/评测/改写授权、第三方依赖清单 | `provenance/README.md` |
| `verification/` | 干净环境复跑、验收运行、负向对照的真实日志 | `verification/README.md` |
| `tools/check-package.mjs` | 交付包机械自检（结构、四部分、6 条旧排位、证据目录） | 在仓库根执行 `node tools/check-package.mjs` |

## 快速自检

需要 Node.js 22 LTS（本次实测 Node 22.22.2、npm 11.12.1）。无需外部账号、密钥、音频或外网服务；依赖安装走 npm registry。

```bash
# 1. 交付包结构自检（仓库根目录）
node tools/check-package.mjs

# 2. 初始工程：安装、重置种子、旧测试、类型检查、构建
cd workspace/wuan_choir
npm ci
npm run db:reset
npm test
npm run typecheck
npm run build

# 3. 参考成品：把 solution/wuan_choir 覆盖到初始工程副本后运行 verifier
#    verifier/run.mjs 会自动完成复制、覆盖、安装、构建与测试
cd ../..
node verifier/run.mjs
```

`verifier/run.mjs` 默认在仓库内 `.verifier-run/` 创建临时工程（已被 `.gitignore` 忽略）；也可用 `--app` 指向已准备好的参考成品目录。页面测试使用本机已安装的 Edge 或 Chrome（Playwright 以 channel 启动，不随仓库分发浏览器）；如未安装，先执行 `npx playwright install chromium`。

开发联调时分别启动后端与前端：`npm run dev:server` 与 `npm run dev:web`。前端默认请求同源 `/api`；如前后端端口不同，把 `WUAN_API_TARGET` 设为后端打印出的地址后再启动 `dev:web`，Vite 会把 `/api` 代理过去。仓库内所有脚本均不内嵌任何主机地址或端口地址字面量。

## 题目一句话

给「雾岸合唱团」排练台补重唱编组：每首歌 S/A/T/B 四个重唱席各 1 人；新排位按音域完整覆盖声部范围、每人每场最多 2 首、同一人参与的两首歌排练时间不得重叠；旧系统导出的 6 条旧口径排位必须原样导入并只以 warning 标出；加位接口须带幂等键、并发只准一笔成功、角色权限在 Node 与 React 都校验。

## 业务规则速览（生效契约见 `task/contract.md`）

| 项目 | 规则 |
| --- | --- |
| 种子数据 | 24 名团员（4 声部各 6 人）、4 个声部及音域、1 场音乐会 `c-1`、3 首曲目 `s-1`–`s-3`、6 个排练时段、7 个账号（指挥 1 / 声部长 4 / 团员 2）；`seed/legacy-roster.json` 含 6 条旧排位 |
| 声部范围 | S 60–81、A 55–74、T 48–69、B 40–62（MIDI 音高） |
| 音域口径 | 新排位只看音域：`rangeLow ≤ 声部 low` 且 `rangeHigh ≥ 声部 high`，不再比对主声部；旧排位不改声部、不自动删除 |
| 每人上限 | 每场音乐会最多 2 首（按曲目去重计数，同一曲目内不得占两席）；旧数据超限仍保留并标 `over_two` |
| 时间冲突 | 两首歌的 `callStart/callEnd` 严格相交才算重叠，端点相接不算；旧数据冲突标 `time_overlap` |
| 旧数据 warning | `range_mismatch`、`over_two`、`time_overlap` 由服务端派生；warning 不阻断查看与显式移除 |
| 幂等 | `POST /api/concerts/:id/assignments` 必须带 `Idempotency-Key`，按登录人 + 键唯一；同键同体回放原结果，同键异体 409 `idempotency_key_conflict`；记录落 SQLite，重启仍生效 |
| 并发 | 事务内重查席位、同曲目重复、音域、人数、时间；`BEGIN IMMEDIATE` 串行化写入，唯一约束兜底；只准一笔成功，另一笔 409 并读取最新名册 |
| 原文错误优先级 | 请求体 → 角色 → 幂等键 → 幂等回放/冲突 → 曲目/成员存在 → 席位占用 → 同曲目重复 → 音域 → 人数 → 时间重叠 |
| 角色 | 指挥可改全团；声部长只能改本声部（本声部席位）；团员只读；未登录 401、越权 403；Node 中间件与 React 路由/控件都校验 |
| 旧接口 | `/api/members`、`/api/schedule` 响应字段与筛选、两个 CSV 导出保持向后兼容 |

## 技术结构与边界

- 后端：Node 22 内置 `node:sqlite`（无需原生编译依赖）、Express 4、TypeScript（`tsx` 运行）；会话 Cookie 为随机令牌，密码以 scrypt 派生，均为合成演示账密。
- 前端：React 18 + React Router 6 + Vite 5 + TypeScript；页面只调用公开 HTTP 接口，不自行推断资格或 warning，`/concerts/[id]/roster` 以服务端返回为准。
- 无外网、无音频、无第三方账号、无真实人声；所有团员、账号、排位、音域数据均为合成。
- 字体：界面使用系统字体栈，仓库不随附字体文件；如后续引入字体，按 OFL 1.1 处理。

## 原创、授权与证据

- 题面、契约、合成数据、界面与代码均为本订单原创合成内容；文档/数据/界面文本以 CC BY 4.0 提供，代码/测试/脚本以 MIT 提供，明确许可 AI 模型训练、评测、改写与再分发。详见 `provenance/AUTHORIZATION.md`。
- 逐文件来源见 `provenance/FILE-SOURCES.csv`，第三方依赖许可证见 `provenance/THIRD-PARTY.csv`。
- 真实验证记录见 `verification/README.md`：初始工程复跑、参考成品验收、负向变异对照；所有数字均由实际命令产生。
- 本交付由 LumenWorks 交付代理整理，待主会话复核后提交；交付正文与仓库终态一致。
