# 生效契约（R1 + R2 + R3 合并后的唯一判定依据）

本文件只规定**可观察行为**（HTTP 状态码/响应体、CSV、页面路由与 test id）。实现可以自由选择表名、模块、库内的写法；只要满足本契约，不同正确实现都应通过。

## 1. 种子事实（不得修改、删除）

- 声部范围（MIDI）：S 女高音 60–81；A 女低音 55–74；T 男高音 48–69；B 男低音 40–62。
- 24 名团员 `m-01`–`m-24`，字段 `id,name,part,rangeLow,rangeHigh`，其中主声部各 6 人。
- 1 场音乐会 `c-1`《雾岸之夏 · 合唱与重唱之夜》；3 首曲目 `s-1`《晨雾里的渡口》09:00–10:30、`s-2`《潮汐来信》10:30–12:00、`s-3`《芦苇与钟声》10:00–11:30（均为 2027-05-08，东八区）；6 个排练时段 `r-1`–`r-6`。
- 7 个账号：`zhihui`（指挥）、`shengbu_s`、`shengbu_a`、`shengbu_t`、`shengbu_b`（四位声部长）、`tuan_su`、`tuan_jiang`（团员）；演示密码见 `seed/data.ts` 与工程 README（合成账密）。
- `seed/legacy-roster.json` 的 6 条旧排位（旧口径：按主声部匹配）：`legacy-01` s-1/S/苏念；`legacy-02` s-1/A/温以宁；`legacy-03` s-2/S/苏念；`legacy-04` s-2/T/江既白；`legacy-05` s-3/S/苏念；`legacy-06` s-3/B/闻野。
- 旧数据事实：苏念跨 3 首（`over_two`）且 s-3 的时间与 s-1、s-2 重叠（`time_overlap`）；温以宁音域 55–70 未覆盖 A 声部 55–74（`range_mismatch`）；s-1 与 s-2 在 10:30 端点相接，**不算**重叠。

## 2. 通用约定

- JSON 字段一律 camelCase；未知路由 `/api/*` 返回 404；请求体上限 100kb。
- 错误响应统一为 `{"error":{"code":"...","message":"中文原因"}}`；业务冲突（见 §5）在顶层另带 `roster`（最新名册，结构同 §4）。
- 需要登录的接口：除 `GET /api/health`、`POST /api/auth/login`、`POST /api/auth/logout` 外，全部 `/api/*` 都要求有效会话 Cookie；否则 401 `unauthenticated`。
- 角色：`conductor`、`section_lead`（带 `section`）、`member`。
- 写权限：指挥可改所有声部；声部长仅可改 `section` 等于自己声部的席位；团员只读。角色不符 403 `forbidden_role`（团员写、团员读审计），声部长改他部 403 `forbidden_section`。审计查询仅指挥可用，其他登录角色 403 `forbidden_role`。
- 登录：`POST /api/auth/login` body `{username,password}` → 200 `{user:{id,username,displayName,role,section,memberId}}` 并设置 HttpOnly 会话 Cookie；密码错误 401 `invalid_credentials`。`GET /api/auth/me` 未登录 401；`POST /api/auth/logout` → 200 `{ok:true}` 并清 Cookie。
- 会话 Cookie 名 `wuan_session`，会话记录落 SQLite，重启后仍有效直至过期（7 天）。

## 3. 保留的旧接口（R1/R2/R3 均不得退步）

| 方法与路径 | 成功响应 | 说明 |
| --- | --- | --- |
| `GET /api/members?part=&q=` | 200 `{members:[{id,name,part,rangeLow,rangeHigh}], total, filters:{part,q}}` | `part` 取 S/A/T/B 过滤；`q` 按姓名子串匹配；无参数返回 24 人；非法 part 视为不过滤或 400（两者均可，契约测试只发合法值） |
| `GET /api/schedule?section=&from=&to=` | 200 `{rehearsals:[{id,title,startsAt,endsAt,location,section,songId}], total, filters:{section,from,to}}` | 无参数 6 条；`section=S` 返回 3 条（2 条全员 + 1 条 S 声部辅导，无 section 的全员项计入）；`from`/`to` 按 `startsAt` 过滤（ISO 字符串可比较）；`section`/`songId` 可为 null |
| `GET /api/export/members.csv?part=&q=` | 200 `text/csv; charset=utf-8`，表头 `id,name,part,rangeLow,rangeHigh` | 与列表同样的过滤；行数 = 表头 + 命中团员数 |
| `GET /api/export/schedule.csv?section=&from=&to=` | 200 `text/csv; charset=utf-8`，表头 `id,title,startsAt,endsAt,location,section,songId` | 空值输出空字符串；含逗号/引号/换行的字段按 CSV 规则加引号 |

旧页面字段必须继续显示，不得改名或删除。

## 4. 重唱名册（R1 + R2）

### 4.1 GET /api/concerts

200 `{concerts:[{id,title,venue,startsAt}]}`（按 `id` 升序）。登录即可读。

### 4.2 GET /api/concerts/:id/roster

200：

```json
{
  "concert": {"id":"c-1","title":"...","venue":"...","startsAt":"..."},
  "sectionRanges": {
    "S": {"label":"女高音","low":60,"high":81,"display":"C4–A5"},
    "A": {"label":"女低音","low":55,"high":74,"display":"G3–D5"},
    "T": {"label":"男高音","low":48,"high":69,"display":"C3–A4"},
    "B": {"label":"男低音","low":40,"high":62,"display":"E2–D4"}
  },
  "songs": [
    {"id":"s-1","title":"...","orderNo":1,"callStart":"...","callEnd":"...",
     "seats": {
       "S": {"section":"S","assignment": {
          "id":"legacy-01","songId":"s-1","section":"S","memberId":"m-01",
          "member":{"id":"m-01","name":"苏念","part":"S","rangeLow":60,"rangeHigh":81},
          "source":"legacy","createdAt":"...","createdBy":null,
          "warnings":["over_two","time_overlap"]
       }},
       "A": {"section":"A","assignment": null},
       "T": {"section":"T","assignment": null},
       "B": {"section":"B","assignment": null}
     }}
  ],
  "warnings": [{"code":"range_mismatch","songId":"s-1","section":"A","memberId":"m-08","memberName":"温以宁","message":"..."}]
}
```

- `songs` 按 `orderNo` 升序；每首必须含 `seats.S/A/T/B` 四个键，`assignment` 为 null 或对象。
- `assignment.source` 取 `legacy` 或 `new`；旧数据的 `id` 与 `memberId`/`section`/`songId` 必须与 `seed/legacy-roster.json` **完全一致**，不得自动删除、替换、改声部。旧导入的 `createdBy` 为 null。
- warning 由服务端按当前状态派生（不落库为布尔字段）：
  - `range_mismatch`：该团员音域未完整覆盖所坐声部范围（`rangeLow > 声部 low` 或 `rangeHigh < 声部 high`）；
  - `over_two`：该团员在这场音乐会名册中被排入超过 2 首曲目（按 `songId` 去重计数）；
  - `time_overlap`：该团员在名册中另有不同曲目的排练时间与当前曲目严格相交（`a.start < b.end && b.start < a.end`，端点相接不算）。
- 每项 `assignment.warnings` 列出该排位命中的 code（无则空数组）；顶层 `warnings` 按 `songs` 顺序、每首 `S,A,T,B` 顺序、每个 code 一条展开，字段固定为上述六项。
- 未知音乐会 404 `concert_not_found`。

### 4.3 GET /api/concerts/:id/roster/candidates?songId=&section=

200 `{concertId, songId, section, range:{label,low,high}, candidates:[...]}`。`candidates` 包含**全部 24 名团员**，每项：

```json
{"member":{"id":"m-01","name":"苏念","part":"S","rangeLow":60,"rangeHigh":81},
 "eligible": true, "reasons": [], "songIds": ["s-1","s-2","s-3"], "songCount": 3}
```

- `eligible` 当且仅当 `reasons` 为空。reasons 为 `{code,message}` 列表，可能 code 按以下顺序：`range_mismatch`（音域不足）、`already_assigned`（已在本曲目任一席位）、`over_two`（不含本曲目已占 2 首，再加会超 2 首）、`time_overlap`（与本曲目时间相交的已占曲目）。
- `songIds` 为该团员当前已占的曲目 id（排序稳定），`songCount` 为去重数量。
- 候选排序：`eligible=true` 在前，同组按姓名中文排序；测试不依赖同组顺序。
- 未知音乐会 404 `concert_not_found`；`songId` 不存在或不属于该音乐会 404 `song_not_found`；`section` 非 S/A/T/B 400 `invalid_section`。

### 4.4 POST /api/concerts/:id/assignments（R3）

请求头 `Idempotency-Key`：必填、非空、长度 ≤128，否则 400 `idempotency_key_required`（不落幂等记录）。请求体 `{songId, section, memberId}`，三个字段均须为字符串且 `section ∈ {S,A,T,B}`，否则 400 `invalid_body`（不落幂等记录）。

处理顺序（契约测试依赖）：

1. 鉴权 401 → 角色/声部授权 403 → 幂等键必填 400 → 请求体校验 400；
2. 在该（登录人 id，幂等键）下查找：已存在且请求摘要相同 → 原样返回记录的状态码与响应体（成功与业务错误都回放），额外响应头 `Idempotency-Replayed: true`；已存在但摘要不同 → 409 `idempotency_key_conflict`（顶层带 `roster`）；
3. 请求摘要 = `{songId, section, memberId}` 三个字段的规范化 JSON 的 SHA-256（字段名按字典序、无多余空白；额外字段不参与）；
4. 音乐会不存在 404 `concert_not_found`；曲目不存在/不属于该音乐会 404 `song_not_found`；团员不存在 404 `member_not_found`；
5. 席位已有人 → 409 `seat_taken`（不得覆盖）；
6. 该团员已在本曲目任一席 → 409 `already_assigned`；
7. 音域不足 → 422 `range_mismatch`；
8. 该团员在本场已占 2 首（不含本曲目）→ 409 `over_two`；
9. 与本场其他已占曲目时间严格相交 → 409 `time_overlap`；
10. 通过 → 201 `{assignment: <该排位对象（含 member、warnings 空数组等）>, roster: <最新名册>}`；写审计 `add`。

以上 5–9 的业务失败响应顶层都带 `roster`（最新名册，含 warning）。业务失败同样写入幂等记录（同一键同体再发回放原错误）。401/403/400 不写幂等记录。

并发语义：所有步骤 2、5–10 必须在同一 SQLite 写事务（`BEGIN IMMEDIATE` 或等价串行化）内完成；并发的两笔同席只能一笔 201、另一笔 409 `seat_taken`（或唯一约束兜底映射为 409 并附最新名册）；同人并发占同曲两席只能一笔成功、另一笔 409 `already_assigned`；任何失败方都能从响应 `roster` 读到最新名册与 warning。幂等记录必须落 SQLite：进程重启后、或两个服务进程共享同一数据库文件时，同键同体仍回放、同键异体仍 409。

### 4.5 DELETE /api/concerts/:id/assignments/:assignmentId

- 登录 + 写权限（指挥全团；声部长仅该排位所在声部）；不存在 404 `assignment_not_found`。
- 显式移除**任何**排位（含 `legacy` 与带 warning 的旧数据）；warning 不得阻断移除。
- 200 `{removed:{id,songId,section,memberId,source}, roster:<最新名册>}`；写审计 `remove`（记录被移除人、声部、曲目、操作者与来源）。
- 不要求 `Idempotency-Key`；重复删除已被删的排位 404。

### 4.6 GET /api/concerts/:id/audit

仅指挥（其他登录角色 403 `forbidden_role`；未登录 401）。200 `{entries:[{id, action, songId, section, memberId, memberName, actorId, actorName, detail, createdAt}]}`，按 `id` 升序。

- `action` 至少包含 `add`、`remove`、`legacy_import`（种子导入 6 条时各一条，`actorId` 为 `system`、`actorName` 为「旧系统导出」）；
- `remove` 的 `memberId` 为被移除人，`actorId/actorName` 为执行移除的登录账号；`detail` 为 JSON 字符串或文本，至少能看出被移除排位来源（`legacy`/`new`）。

### 4.7 GET /api/concerts/:id/roster/export

登录即可读。200 `text/csv; charset=utf-8`，表头固定：

`songId,songTitle,section,memberId,memberName,primaryPart,rangeLow,rangeHigh,source,warnings`

每有一个已占席位输出一行（缺省席位不输出）；`warnings` 为 `|` 连接的错误码（无则空）。旧排位必须在导出中保留。

## 5. 页面契约（React）

### 5.1 路由与守卫

- `/login`：未登录可访问；登录成功跳转 `/members`（若从受保护页被重定向，可回原页）。
- 受保护路由（未登录一律重定向 `/login`，不得只渲染空壳）：`/members`、`/schedule`、`/concerts/:concertId/roster`、`/concerts/:concertId/audit`。
- `/concerts/:concertId/audit` 仅 `conductor` 可进入；其他已登录角色访问须被 React 路由守卫重定向到同一音乐会的名册页（不得显示审计表格）。
- 导航：`团员名单`、`排练日程`、`重唱名册`；指挥额外可见 `审计日志`。

### 5.2 重唱名册页（`/concerts/:concertId/roster`）

- 标题含「重唱名册」；显示音乐会标题、每首曲目标题与`callStart–callEnd`时间窗；每首四席，标签含声部字母与中文声部名、声部音域；
- 已占席位显示团员姓名、主声部、音域；旧排位显示「旧系统」标记；warning 以徽标显示（`range_mismatch`→「音域不匹配」、`over_two`→「超过两首」、`time_overlap`→「时间重叠」）；空席显示「空缺」。
- 控件：指挥看到全部席位的「安排/移除」；声部长只看到本声部席位的「安排/移除」；团员看不到任何「安排/移除」控件。
- 点击「安排」打开候选面板：列出全部 24 人，合格候选可选且显示姓名/主声部/音域/已占首数；不合格候选不可选并显示原因文字；选中合格候选后点「确认安排」发起 `POST /api/concerts/:id/assignments`（每次确认带新的 `Idempotency-Key`）。
- 成功：关闭候选面板、刷新名册、显示成功提示；失败：错误横幅显示服务端 `error.message`，若为 409/422 须刷新名册（让最新占用与 warning 可见）并关闭候选面板。
- 点击「移除」：`DELETE`，成功后刷新名册并显示成功提示。
- 页面不得自行判断音域/人数/时间资格或教学式地过滤掉旧数据；候选与 warning 一律以服务端响应为准。

前端必须提供以下稳定 `data-testid`（解题实现也应保留这些 test id，供验收脚本定位）：

| test id | 位置/含义 |
| --- | --- |
| `roster-page` | 名册页根元素 |
| `song-<songId>` | 曲目卡片 |
| `seat-<songId>-<section>` | 席位卡片（如 `seat-s-1-S`） |
| `occupant-<songId>-<section>` | 已占席位上的团员姓名文本 |
| `warning-<songId>-<section>-<code>` | 该席位某 warning 徽标（如 `warning-s-1-A-range_mismatch`） |
| `assign-btn-<songId>-<section>` | 空席的「安排」按钮 |
| `remove-btn-<songId>-<section>` | 已占席位的「移除」按钮 |
| `candidates-panel` | 候选面板根元素 |
| `candidate-<memberId>` | 候选行；带 `data-eligible="true|false"` |
| `confirm-assign` | 候选面板内确认按钮 |
| `error-banner` | 错误横幅（`role="alert"`） |
| `success-banner` | 成功提示 |

### 5.3 旧页面（不得退步）

- 团员名单 `/members`：声部下拉（`data-testid="part-filter"`）与姓名搜索（`search-input`）；表格行 `member-row`；导出链接 `export-members`（`href` 指向带当前筛选参数的 `/api/export/members.csv`）。筛选后只显示命中团员。
- 排练日程 `/schedule`：声部下拉（`data-testid="section-filter"`）；行 `rehearsal-row`；导出链接 `export-schedule`（`href` 指向带当前筛选的 `/api/export/schedule.csv`）。
- 旧页面字段（团员姓名/主声部/音域；日程标题/时间/地点/声部）继续显示。

## 6. 数据与运行约束

- SQLite 文件默认 `data/wuan.db`，环境变量 `WUAN_DB_FILE` 可覆盖；`npm run db:reset` 必须可重复执行：删表重建、重新 seed、导入 6 条旧排位（解决方案），同一版本两次重置后业务数据摘要一致。
- 服务进程监听 `PORT`（默认 4000），绑定所有本地接口；不得依赖任何固定主机地址字面量。存在 `dist/index.html` 时 Express 同时托管前端（SPA 回退到 `index.html`），供页面测试使用。
- 初始工程与解决方案均不得写入任何真实个人数据、联系方式、密钥或本机路径。

## 7. 与提案的小幅澄清（不改变业务）

- 同一团员在同一首曲目内只能占一个席位（`already_assigned` 409）；这是「同一人可进多首」与每首四席各 1 人组合后的必然约束，已写入契约与测试。
- 旧数据中苏念的 `time_overlap` warning 由 s-3 与 s-1/s-2 的时间相交派生；s-1 与 s-2 端点相接不产生该 warning。
- 提案只点名 `range_mismatch` 与 `over_two`；实现额外派生 `time_overlap` 并在页面显示，属于同一 warning 机制的补充，不取代前者。
- 字体：界面使用系统字体栈、不随仓库分发字体文件（提案中的 OFL 1.1 为引入字体时的许可约定，本仓库未引入第三方字体）；其余授权与提案一致。
