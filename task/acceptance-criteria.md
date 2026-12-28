# 验收标准（AC1–AC5）与证据映射

> 原文（来自 REQUIREMENT.md）：
> 1. 一道完整的「React + Node·需求变更」题：任务说明、初始 workspace、参考解、verifier 齐全。
> 2. 环境能独立启动并稳定复现。
> 3. verifier 由工程师独立设计复核，覆盖功能与回归，含正确性检查，适用时含性能/交互。
> 4. 不完整实现与规避测试不通过；不同正确实现均通过。
> 5. 附来源与授权说明。

## AC1 完整题包

- 入口：仓库根 `node tools/check-package.mjs`。
- 检查：`task/`（三轮原文 + 取代关系 + 契约 + AC）、`workspace/wuan_choir/`（初始工程）、`solution/`（参考成品覆盖层 + patch + 说明）、`verifier/`（API/页面/并发/变异）存在且可解析；`seed/legacy-roster.json` 恰为 6 条；脚本列出四部分与 6 条旧排位。
- 预期：退出码 0；输出含「四部分」与 6 条旧排位明细。
- 证据：`verification/check-package-output.txt`。

## AC2 独立启动与稳定复现

- 初始工程（干净副本）：`npm ci`、`npm run db:reset`、`npm test`、`npm run typecheck`、`npm run build`、`npm run dev:server` 启动并响应 `/api/health` 与登录后 `/api/members`、`npm run dev:web` 启动并提供页面，全部退出码 0。
- 参考成品（初始工程 + `solution/wuan_choir/` 覆盖层，干净副本）：同样全部通过；`npm run seed:digest` 连跑两次一致，且含 24 名团员、3 首曲目、6 条旧排位。
- 无外网服务、密钥、音频依赖；安装仅需 npm registry。
- 证据：`verification/repro/` 下安装、重置、测试、类型检查、构建、启动探活与摘要日志；`verification/README.md` 索引。

## AC3 独立 verifier 覆盖功能、回归与交互

- 只通过公开 HTTP 与页面可观察行为测试；不导入参考解内部模块；不锁表名/组件名。
- API（Vitest + Supertest/HTTP）：登录/401、旧接口字段与筛选、CSV 导出回归、旧排位原样与 warning、音域替代主声部、ring 边界、每人上限、端点相接、幂等同键同体/异体 409/按登录人隔离/重启回放、角色 403、显式移除与审计、候选计算。
- 页面（Playwright，Edge/Chrome channel）：登录、旧排位与 warning 展示、候选与冲突原因、成功加位、移除与审计、越权不可见且直接调用 API 被拒、路由守卫（团员访问审计被重定向）、旧筛选与导出回归、并发冲突错误态（过期页面 409 后刷新）。
- 并发（双服务进程共享同一 SQLite 文件）：同席竞态只一笔成功、同人同曲双席只一笔成功、同键同体并发只产生一条排位且全部回放。
- 证据：`verification/acceptance/`（API 与页面原始日志、summary JSON）；`verifier/README.md`。

## AC4 不完整实现与规避测试不通过；不同正确实现均通过

- 变异对照（`verifier/mutations.mjs`）在参考成品副本上逐一注入缺陷后运行定向测试，必须**失败**：
  1. 只校验主声部、不看音域；
  2. 忽略时间重叠；
  3. 端点相接误判为重叠；
  4. 不派生 `over_two` warning；
  5. 自动删除/跳过旧排位；
  6. 把 warning 当阻断、禁止移除旧排位；
  7. 幂等只在内存（不持久化/不查表）；
  8. 同键异体不校验摘要、仍回放原结果；
  9. 同席不做重查/事务/唯一约束（顺序请求即可双写同席；并发脚本另行核对竞态只一笔成功）；
  10. API 跳过角色校验（只靠前端隐藏）；
  11. 破坏旧 `/api/members` 字段（回归）；
- 预期：每个变异至少一条定向测试失败，脚本退出码 0 并写 `verification/negative/summary.json`；参考解本身上述定向测试全部通过（`verification/acceptance/`）。
- 多实现兼容：verifier 只断言契约中的状态码、字段、warning code 集合与 test id，不锁内部表名、模块名、日志文本；错误消息只断言包含服务端返回的原因或类别，不比对完整中文句子。
- 证据：`verification/negative/` 各变异日志与摘要。

## AC5 来源与授权

- `provenance/`：`AUTHORIZATION.md`（原创、虚构声明、AI 训练/评测/改写授权、CC BY 4.0 / MIT / 依赖许可）、`FILE-SOURCES.csv`（逐文件作者/来源/许可证/授权）、`THIRD-PARTY.csv`（直接依赖及许可证）、`ac5-provenance.txt`（对照结论与指纹）。
- 数据全部合成：合唱团、团员、音域、曲目、排位、账号均为虚构；无真实人声、身份、联系方式、凭据。
- 与既往题的对照：`verification/ac5-provenance.txt` 记录本次合成夹具的指纹（成员/曲目/旧排位摘要）与冲突结论 0。
