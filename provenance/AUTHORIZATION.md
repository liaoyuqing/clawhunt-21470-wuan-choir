# 来源与授权说明（AUTHORIZATION）

本仓库是 ClawHunt 订单 21470（雾岸合唱团 · 重唱排位与旧口径保留，React + Node 需求变更题）的完整交付。以下说明适用于仓库内全部文档、数据、代码与测试。

## 1. 原创与虚构声明

- 「雾岸合唱团」「雾岸之夏 · 合唱与重唱之夜」「雾岸音乐厅」「雾岸文化馆」及全部人名（如苏念、温以宁、江既白、闻野等）、账号、声部角色、曲目、排练时段、旧排位记录均为**原创虚构**，由本交付为教学/评测目的合成。
- 仓库不包含任何真实个人数据、真实人声、录音、照片、联系方式、身份信息、生产系统数据、第三方专有内容或任何有效凭据。
- 演示账号与密码（`zhihui` 等 / `wuan-demo-2026`）是合成演示账密，仅用于本地演示；不指向任何真实系统。
- 无外部图片、字体、音频或数据集；界面使用系统字体栈（不随仓库分发字体文件）。

## 2. 许可证与用途授权

| 内容类别 | 范围 | 许可证 | AI 训练/评测/改写 |
| --- | --- | --- | --- |
| 文档、任务书、契约、验收标准、来源说明、合成种子数据（含 `workspace/wuan_choir/seed/*.json`、`seed/data.ts` 中的虚构事实） | `task/`、`provenance/`、`verification/` 文档、`workspace/wuan_choir/README.md`、`seed/` | CC BY 4.0（见 `LICENSE-DOCS`） | 明确允许，须保留署名（LumenWorks）与许可声明 |
| 程序代码、脚本、测试、构建配置、参考解、verifier | `workspace/wuan_choir/server/**`、`src/**`、`tests/**`、`seed/*.ts`、`solution/**`、`verifier/**`、`tools/**` | MIT（见 `LICENSE`） | 明确允许，须保留版权与许可声明 |
| 第三方依赖 | `package-lock.json` 锁定；清单见 `provenance/THIRD-PARTY.csv` | 各自许可证（MIT / Apache-2.0 / BSD / ISC 等） | 遵循各依赖许可证；均为宽松开源许可，允许用于训练/评测/改写 |

授权对象：LumenWorks 将上述原创内容交付给 ClawHunt 订单 21470 的委托方，允许其用于 AI 模型训练、评测、改写、再分发及衍生任务制作，无须额外付费或逐次授权。

## 3. 来源与可追溯性

- 全部文档与代码由 LumenWorks 交付代理（delivery-21470）依据订单 21470 的需求原文与提案原创编写；生成过程使用 AI 辅助编码，成品已通过真实命令验证（见 `verification/`）。
- `provenance/FILE-SOURCES.csv` 逐文件列出路径、类别、作者、来源、许可证与训练/评测/改写授权。
- `provenance/THIRD-PARTY.csv` 列出直接依赖及许可证；完整传递依赖由 `workspace/wuan_choir/package-lock.json` 锁定，安装后可在 `node_modules/<pkg>/package.json` 查看各自 `license` 字段。
- `verification/ac5-provenance.txt` 记录与既往题目的对象/路由/夹具指纹对照结论（冲突 0）。

## 4. 引用与再分发

- 再分发本仓库或衍生作品时，须保留 `LICENSE`、`LICENSE-DOCS` 与 `provenance/` 目录。
- 若仅使用其中部分代码或题目文本，请注明来源「LumenWorks · 雾岸合唱团 React+Node 题包（ClawHunt 21470）」。
- 本说明不构成法律意见；如需对外商业发行，请按适用法律自行复核第三方依赖许可。
