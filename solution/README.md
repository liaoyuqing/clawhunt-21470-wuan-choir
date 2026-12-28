# 参考成品（solution）

`solution/wuan_choir/` 是**覆盖层**：把其中文件按相对路径覆盖到 `workspace/wuan_choir/` 即得到参考成品。`solution/solution.patch` 是等价的统一 diff（在 `workspace/wuan_choir/` 内执行 `git apply ../../solution/solution.patch` 应用）。

## 覆盖的文件

| 文件 | 变更 |
| --- | --- |
| `server/db.ts` | 增加 `assignments`（`UNIQUE(song_id, section)`、`UNIQUE(song_id, member_id)`）、`audit_logs`、`idempotency_keys`（主键 `(user_id, key)`）三张表与 dropSchema 清理 |
| `server/csv.ts`（新增） | CSV 转义与拼接（从 `server/app.ts` 抽出共用） |
| `server/roster.ts`（新增） | 名册组装、warning 派生（`range_mismatch`/`over_two`/`time_overlap`）、候选计算、旧排位导入、审计与幂等读写、名册 CSV |
| `server/rosterRoutes.ts`（新增） | `/api/concerts` 系列路由：名册、候选、导出、审计、新增（事务 + 幂等 + 唯一约束兜底）、删除（显式移除 + 审计） |
| `server/app.ts` | 挂载 `registerRosterRoutes(app, db)`，CSV 工具改为从 `csv.ts` 导入并再导出 |
| `seed/seed.ts` | 种子事务内调用 `importLegacyAssignmentRows(db, legacy)` 原样导入 6 条旧排位并写 `legacy_import` 审计 |
| `seed/digest.ts` | 摘要加入排位与审计动作计数（不含时间戳，保证两次重置摘要一致） |
| `src/pages/RosterPage.tsx`（新增） | 重唱名册页：四席、旧系统标记、warning 徽标、候选面板（全员 24 人、原因展示）、成功/错误横幅、409/422 后刷新名册、test id 按契约 |
| `src/pages/AuditPage.tsx`（新增） | 审计日志页（仅指挥） |
| `src/roster.css`（新增） | 名册/候选/审计样式 |
| `src/App.tsx` | 导航（团员名单、排练日程、重唱名册、指挥可见审计日志）、受保护路由、`/concerts/:concertId/audit` 的非指挥重定向守卫 |

说明：`server/index.ts`、`server/auth.ts`、`seed/data.ts`、`seed/legacy-roster.json`、`tests/*`、旧页面（登录/名单/日程）与初始工程相同，不在覆盖层内。`seedIfEmpty`（并发启动安全种子）已在初始工程中提供，覆盖层沿用。

## 实现要点（对照契约）

- **规则**：`checkAssignable` 在 `BEGIN IMMEDIATE` 事务内重查：席位占用 → 同曲目重复 → 音域覆盖（`rangeLow ≤ low && rangeHigh ≥ high`，不再看主声部）→ 每人 2 首上限 → 时间严格相交（`a.start < b.end && b.start < a.end`，端点相接合法）。旧排位与新增排位同样参与占用与 warning 计算。
- **幂等**：`idempotency_keys(user_id, key)` 持久化；请求摘要为 `{memberId, section, songId}` 规范 JSON 的 SHA-256；同键同体回放原状态码与响应体（附 `Idempotency-Replayed: true`），同键异体 409 `idempotency_key_conflict`；业务失败（404/409/422）也写记录与回放；401/403/400 不写。
- **并发**：所有读写判断在一个 `BEGIN IMMEDIATE` 事务内完成，SQLite 串行化写事务；唯一约束 `(song_id, section)` 与 `(song_id, member_id)` 兜底，冲突映射为 `seat_taken`/`already_assigned` 并返回最新名册。fail-closed：不接受“先查后写”的竞态窗口。
- **旧数据**：`importLegacyAssignmentRows` 在种子事务内原样插入 `seed/legacy-roster.json` 的 6 条（不校验音域、不因超 2 首或时间重叠跳过），并写 6 条 `legacy_import` 审计（`actorId: system`、`actorName: 旧系统导出`）。
- **warning 不阻断**：`DELETE /api/concerts/:id/assignments/:assignmentId` 允许移除任何来源的排位（含 `legacy` 与带 warning 者），移除写 `remove` 审计并重算名册。
- **权限**：POST/DELETE 的 Node 侧先判角色与声部（401/403），前端只在 `canWrite(section)` 为真时渲染按钮；审计接口仅指挥。
- **兼容**：`/api/members`、`/api/schedule` 与两个 CSV 导出未改动字段与排序。

## 验证

参考成品的构建/测试与独立 verifier 见仓库根 `README.md` 与 `verifier/README.md`；真实运行日志见 `verification/`。
