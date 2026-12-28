# 独立 verifier（雾岸合唱团 · 重唱排位）

本目录的验收测试**只通过公开 HTTP 与页面可观察行为**检验 `task/contract.md`；不导入参考解的业务模块、不锁表名、模块名或组件内部结构。换一套满足契约的实现（不同表名、不同组件拆分、条件更新或唯一约束方案）同样应通过。

## 组成

| 文件 | 覆盖 | 运行方式 |
| --- | --- | --- |
| `tests/helpers.ts` | 夹具：临时 SQLite 文件 + Express App + 登录会话；不依赖外部服务 | 被各测试文件引用 |
| `tests/roster-legacy.test.ts`（7 条） | 名册结构、6 条旧排位原样保留、`range_mismatch`/`over_two`/`time_overlap` 派生、端点相接不算重叠、401/404/400 | Vitest |
| `tests/rules.test.ts`（7 条） | 音域覆盖（含边界等号、跨主声部）、`already_assigned`、每人最多 2 首、时间严格相交、候选资格与原因顺序、请求校验与 409 带最新名册 | Vitest |
| `tests/idempotency.test.ts`（6 条） | 同键同体回放、同键异体 409、失败响应也回放、按登录人隔离、重启后仍生效、不同键互不干扰 | Vitest |
| `tests/permissions.test.ts`（5 条） | 未登录 401、团员只读 403、声部长仅本声部 403、审计仅指挥、越权不落幂等记录 | Vitest |
| `tests/remove-audit.test.ts`（4 条） | 旧排位可显式移除（warning 不阻断）、更换须移除再新增、重复删除 404、审计 6+add+remove 留痕与持久化 | Vitest |
| `tests/regression.test.ts`（5 条） | `/api/members`、`/api/schedule` 字段/筛选/CSV 导出回归；排位变更后旧接口响应不变；登录/登出/404 | Vitest |

合计：API 6 个文件 34 条用例；页面 60 项断言；并发 22 项断言；变异 11 项。真实运行计数以 `verification/acceptance/` 与 `verification/negative/` 的日志为准。
| `e2e/pages.mjs`（59 项断言） | Playwright（Edge/Chrome）：登录与路由守卫、旧页面筛选/导出、名册与 warning 展示、候选面板（24 人、合格/不合格原因）、成功加位、过期页面 409 错误态与刷新、显式移除、审计页、声部长/团员控件与 API 403、审计 URL 守卫 | `node verifier-e2e/pages.mjs` |
| `concurrency.mjs`（22 项断言） | 两个独立服务进程共享同一 SQLite 文件：同席竞态只一笔成功、同一人并发占同曲两席、同键同体并发只落一条且回放、同一人并发进两首相交曲目、重启后幂等仍回放/仍冲突、最终唯一性不变量 | `node verifier-concurrency.mjs` |
| `mutations.mjs`（11 项变异） | AC4 负向对照：逐项注入缺陷后运行定向测试，必须失败（见 `task/acceptance-criteria.md` 清单；M9 为顺序请求即可双写同席的定向规则用例，M1–M11 全部被捕获） | `--mutations` |

## 一键运行

```bash
# 在仓库根执行；自动在 .verifier-run/app 组装（初始工程 + solution 覆盖层）、npm ci、类型检查、构建、三类测试
node verifier/run.mjs --logs verification/acceptance

# 追加 AC4 变异对照（在 .verifier-run/app 内临时注入缺陷并自动恢复）
node verifier/run.mjs --logs verification/acceptance --mutations

# 对解题方自己的实现运行（该目录需已 npm ci 并含 src/、server/、seed/；会覆盖写入 verifier-tests/ 等副本）
node verifier/run.mjs --app <工程目录>
```

环境：Node.js 22 LTS（本次实测 22.22.2）。页面测试优先使用本机已安装的 Edge / Chrome（`channel: msedge` 或 `chrome`），都没有时回退 Playwright 自带 Chromium（需先 `npx playwright install chromium`）。不访问外网、不使用账号或密钥。

`run.mjs` 默认保留 `.verifier-run/app` 供复查（已在 `.gitignore` 中忽略）；`--logs <dir>` 时把每一步的原始输出、页面 summary、并发 summary、变异日志写入该目录。

## 与契约的对应

| 契约条款 | 测试位置 |
| --- | --- |
| §4.2 名册结构、旧排位原样、warning 派生、端点相接 | `roster-legacy.test.ts`、`e2e/pages.mjs` 名册段 |
| §4.3 候选全部 24 人、资格与 reasons 顺序、已占首数 | `rules.test.ts`「候选」、`e2e` 候选面板段 |
| §4.4 请求顺序、同键同体/异体、5–9 业务失败带 roster、事务重查、并发、持久化 | `rules.test.ts`、`idempotency.test.ts`、`permissions.test.ts`、`concurrency.mjs` |
| §4.5 显式移除、warning 不阻断、审计 | `remove-audit.test.ts`、`e2e` 移除与审计段 |
| §4.6 审计仅指挥、legacy_import/add/remove、字段 | `remove-audit.test.ts`、`permissions.test.ts`、`e2e` 审计页段 |
| §4.7 重唱名册 CSV 导出 | `smoke` 见正文；`e2e` 检查 `export-roster` 链接 |
| §5 页面路由、守卫、test id、错误态、旧页面 | `e2e/pages.mjs` |
| §3 旧接口与导出回归 | `regression.test.ts`、`e2e` 旧页面段 |
| AC4 不完整实现不通过、不同正确实现均通过 | `mutations.mjs` 11 项 + 测试只断言公开行为与契约字段 |

## 复核说明（如实记录）

- 参考解与 verifier 由同一交付代理（LumenWorks delivery-21470）在同一批工作中产出；verifier **不引用参考解内部模块、不比对内部实现**，所有断言来自 `task/contract.md` 与 `task/acceptance-criteria.md`。
- 提交前由主会话（另一执行者）做 A.0 复核；真正独立第二人评审未在本交付内声称完成。
- 两轮验证（初始工程、参考成品）的真实命令与退出码见 `verification/README.md`；本目录不含自报通过结论。
