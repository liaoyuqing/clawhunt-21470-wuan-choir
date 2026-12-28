# 验证记录与证据索引（verification）

本目录只收录**真实命令产生**的输出与摘要，不含手写估计值。环境：Windows、Node v22.22.2、npm 11.12.1、本机 Microsoft Edge（Playwright `channel: msedge`，headless）。所有 URL 通过本机主机名访问，日志经脱敏不含本机绝对路径。

## 目录

| 路径 | 内容 |
| --- | --- |
| `check-package-output.txt` | 仓库根 `node tools/check-package.mjs` 的完整输出（退出码 0） |
| `ac5-provenance.txt` | AC5 合成事实指纹与既往题目对照（扫描 116 个历史订单目录，冲突 0）；与 `provenance/ac5-provenance.txt` 同内容 |
| `repro/` | 两轮复跑（初始工程；初始工程 + solution 覆盖层）的安装、类型检查、测试、构建、重置、摘要与启动探活日志 |
| `acceptance/` | 最终 verifier 运行：install/typecheck/build/api-tests/e2e-tests/concurrency-tests 日志、`run-summary.json`、`e2e-summary.json`、`concurrency-summary.json`、`screenshots/` |
| `negative/` | AC4 变异对照：`M1.log`–`M11.log` 与 `mutations-summary.json`（11/11 被捕获） |

## 第一轮：初始工程（不含参考解）

| 步骤 | 结果 | 日志 |
| --- | --- | --- |
| `npm ci` | EXIT=0 | `repro/initial-install.log` |
| `npm run typecheck` | EXIT=0 | `repro/initial-typecheck.log` |
| `npm test` | EXIT=0，3 文件 10 条通过 | `repro/initial-test.log` |
| `npm run build` | EXIT=0（tsc 服务端 + vite 前端） | `repro/initial-build.log` |
| `npm run db:reset` ×2、`npm run seed:digest` ×2 | EXIT=0；两次摘要均为 `50f8c74d79737178`（24 团员/4 声部/1 音乐会/3 曲目/6 时段/7 账号/6 旧排位） | `repro/initial-reset.log`、`repro/initial-digest-1.log`、`repro/initial-digest-2.log` |
| `npm run dev:server` 探活 | EXIT=0；health 200、登录 200、members 24、schedule 6；名册接口 404（初始尚未实现，符合起点） | `repro/initial-server-probe.log` |
| `npm run dev:server` + `npm run dev:web` | EXIT=0；Vite 首页 200 且含标题，经 Vite 代理 `/api/health` 200 | `repro/initial-web-probe.log` |

## 第二轮：参考成品（初始工程 + `solution/wuan_choir/` 覆盖层）

| 步骤 | 结果 | 日志 |
| --- | --- | --- |
| `npm ci` | EXIT=0 | `repro/solution-install.log` |
| `npm run typecheck` | EXIT=0 | `repro/solution-typecheck.log` |
| `npm test`（旧测试回归） | EXIT=0，3 文件 10 条通过 | `repro/solution-test.log` |
| `npm run build` | EXIT=0 | `repro/solution-build.log` |
| `npm run db:reset` ×2、`npm run seed:digest` ×2 | EXIT=0；两次摘要均为 `5589add34e96f446`（24 团员/3 曲目/6 旧排位/6 排位/审计 legacy_import 6） | `repro/solution-reset.log`、`repro/solution-digest-1.log`、`repro/solution-digest-2.log` |
| `npm run dev:server` 探活 | EXIT=0；名册 200，6 条旧排位、7 条 warning | `repro/solution-server-probe.log` |
| `npm run dev:server` + `npm run dev:web` | EXIT=0；Vite 首页 200，经代理 `/api/health` 200 | `repro/solution-web-probe.log` |

汇总：`repro/repro-summary.json`（`ok: true`，含每步 exitCode、两次 digest 对象）。复跑脚本为 `repro-run` 流程（干净副本 → npm ci → …）；两个副本位于仓库之外且已被 `.gitignore` 排除。

## 第三轮：最终 verifier 运行（`node verifier/run.mjs --logs verification/acceptance --mutations`）

运行在仓库外临时副本（初始工程 + solution 覆盖层；`run.mjs` 默认组装到 `.verifier-run/app`，该目录已在 `.gitignore` 中忽略，本次为避免运行产物入仓，用 `--app` 指向仓库外同内容副本，先 npm ci 再 typecheck/build）。`run-summary.json`：typecheck/build/api-tests/e2e-tests/concurrency-tests/mutation-tests **六步 exitCode 均为 0**，`ok: true`（install 步骤由组装方完成；安装与构建日志另见 `repro/solution-install.log`、`acceptance/typecheck.log`、`acceptance/build.log`）。

- API（Vitest + Supertest）：6 个测试文件、**34 条用例全部通过**（`acceptance/api-tests.log`）。覆盖名册结构/旧排位原样/三类 warning/端点相接、音域边界与跨主声部、每人 2 首上限、时间严格相交、候选 24 人与 reasons 顺序、幂等同键同体/异体/失败回放/按登录人隔离/重启持久化、401/403、显式移除旧排位、审计与持久化、旧接口与 CSV 回归。
- 页面（Playwright + Edge headless）：**60 项断言全部通过**（`acceptance/e2e-tests.log`、`e2e-summary.json`）。六张截图（`acceptance/screenshots/`）：`members-filtered.png`（团员名单按 A 声部筛选 + 搜索温以宁）、`roster-initial.png`（指挥视图：3 首曲目、6 条旧排位、旧系统标记与三类 warning 徽标）、`roster-conflict-error.png`（过期页面确认后错误横幅 + 名册刷新为白露占位）、`audit-conductor.png`（指挥审计页 9 条记录）、`roster-section-lead.png`（声部长仅本声部按钮、移除旧排位并安排许清和）、`roster-member-readonly.png`（团员只读、无任何安排/移除按钮）。
- 并发（双服务进程共享同一 SQLite 文件）：**22 项断言全部通过**（`acceptance/concurrency-tests.log`、`concurrency-summary.json`）。4 笔并发抢同席恰好 1 笔 201 + 3 笔 409 seat_taken；同一人并发进同曲两席 1 笔 201 + 1 笔 409 already_assigned 且只落一条；同键同体并发两笔均 201 且 assignment id 相同、恰好一笔回放；同一人并发进两首相交曲目 1 笔 201 + 1 笔 409 time_overlap；重启后回放/冲突仍生效；最终 8 条排位且席位与同曲成员均无重复。
- 变异对照：**11 项全部被捕获**（`negative/mutations-summary.json`：`caught: 11, total: 11, allCaught: true`；M1–M11 日志见 `negative/`）。

## 复跑方式

```bash
# 仓库根：结构自检（退出 0）
node tools/check-package.mjs

# 最终验收（自动组装 .verifier-run/app，npm ci + typecheck + build + API + 页面 + 并发 + 11 项变异）
node verifier/run.mjs --logs verification/acceptance --mutations
```

`run.mjs --logs <acceptance 目录>` 时，变异日志与 summary 写到同级 `negative/`（本目录结构）。重跑会刷新上述日志；本文档中的数字以对应日志为准。
