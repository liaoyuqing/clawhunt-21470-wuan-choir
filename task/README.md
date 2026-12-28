# 任务说明：雾岸合唱团 · 重唱排位与旧口径保留

## 你的起点

`workspace/wuan_choir/` 是一个可运行的合唱团排练台：Express + TypeScript + SQLite 后端，React 18 + Vite + TypeScript 前端。已经有：

- 登录会话（Cookie）、`GET /api/auth/me`、`POST /api/auth/login`、`POST /api/auth/logout`；
- 团员名单 `GET /api/members`（按声部筛选、按姓名搜索）与页面；
- 排练日程 `GET /api/schedule`（按声部、起始时间筛选）与页面；
- 团员/日程 CSV 导出 `GET /api/export/members.csv`、`GET /api/export/schedule.csv`；
- 旧 Vitest + Supertest 测试（登录、名单、日程、导出）；
- `seed/legacy-roster.json`：旧系统按「主声部匹配」口径导出的 6 条旧排位（只导出，尚未入库）。

初始工程**没有**重唱名册数据模型、没有 `/api/concerts/[id]/roster` 与排位开关接口、没有重唱页面。旧名单/日程页面与筛选导出必须保持可用。

## 目标

在初始工程上完成三轮需求变更（R1 → R2 → R3），最终交付满足 `task/contract.md` 的参考成品：

1. 重唱名册：每首歌 S/A/T/B 四个重唱席各 1 人，页面展示候选、四席与冲突原因；
2. 指挥改口径：新排位不再看主声部，改为音域完整覆盖声部范围；每人每场最多 2 首；旧系统导出的 6 条旧排位原样导入、不自动删除、不改声部，只标 warning；更换必须显式移除并写审计；R1 的每席一人、时间不重叠、旧筛选/导出/字段保留；
3. 幂等与并发：加位接口必须带 `Idempotency-Key`（按登录人 + 键唯一）；同键同体回放原结果，同键异体 409；并发写同席、超 2 首或时间重叠只准一笔成功，另一笔 409 并拿到最新名册与 warning；事务内重查；端点相接不算重叠；角色权限在 Node 与 React 都校验。

## 阅读顺序

1. 本文件；
2. `task/r1-original.md`、`task/r2-original.md`、`task/r3-original.md`（三轮原文）；
3. `task/changes-summary.md`（哪条被哪条取代）；
4. `task/contract.md`（**唯一生效契约**：数据、接口、状态码、错误优先级、warning、角色、页面与 test id）；
5. `task/acceptance-criteria.md`（AC1–AC5 与证据映射）；
6. `workspace/wuan_choir/README.md`（运行命令与种子数据）。

## 约束

- 只改 `workspace/wuan_choir/` 内的代码（在你的作答分支/副本中）；不要把 `solution/`、`verifier/` 的代码复制进初始工程来冒充实现。
- 不修改种子事实（24 名团员、4 声部、1 场音乐会、3 首曲目、6 个排练时段、7 个账号、6 条旧排位数据）；可增加结构但不得删除既有字段。
- 无需外网服务、密钥、音频或真实个人数据；所有数据均为合成。
- 不允许以「前端隐藏按钮」代替服务端鉴权；不允许用内存态代替幂等持久化。
- 不锁定实现细节：表名、模块拆分、框架内的组件命名自由；验收只看公开 HTTP 行为、页面可观察结果与契约中的 test id。

## 交付形态（供出题方/评分方核对）

- 解题方提交：对 `workspace/wuan_choir/` 的代码修改（等价于参考解覆盖层）；
- 评分方运行：`node verifier/run.mjs`（会把 `solution/wuan_choir/` 覆盖到初始工程副本后安装、构建、执行 API + 页面测试；解题方可把覆盖层路径改为自己的产物目录）；
- 自检：`node verifier/run.mjs --app <你的工程目录>`（该目录需已执行 `npm ci` 且含 `src/`、`server/`、`seed/`）。
