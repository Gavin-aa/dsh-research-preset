---
name: research-workspace
description: >-
  科研工作区的统一目录约定。开工前先勘察已有结构再提议,不擅自搬动用户文件;给出
  papers/refs/data/figures/drafts/experiments/reviews/slides/.research 各目录的职责、
  命名规则与只读边界,并说明 deeppapernote、organize-wiki、labrat、paper-redteam、
  scipilot 等已装 skill 的产物各落哪里。适用:新建科研项目、整理散落文件、问"这些东西该
  放哪"、给一组已装科研 skill 定共同落点。
---

# Research Workspace — 科研工作区约定

这个 skill 只做一件事:让同一套科研 skill 的产物落在同一棵目录树里,并且不破坏用户已有的组织方式。

## 铁律

1. **先勘察,后提议。** 动手前先看当前目录:`ls`、`find . -maxdepth 2 -type d`、找 `*.tex`/`*.bib`/`README*`/`notes*`。用户已经有结构就用用户的,只补缺口。
2. **不擅自搬动。** 移动、重命名用户既有文件必须逐条确认。可以提议,不能默认执行。
3. **原始数据只读。** `data/raw/` 下的文件永不原地修改,一切派生写到 `data/processed/`。
4. **一处存放。** 同一份内容只存在一个位置,需要多处可见时用软链或在 `.research/index.md` 里登记路径,不做副本。
5. **不空建目录。** 只建真正会被用到的目录;空目录是噪音。

## 推荐布局

```text
<project>/
  papers/        # 论文卡片与精读笔记(一篇一个 <slug>/ 或 <slug>.md)
  refs/          # 原文 PDF、.bib、RIS、导出的 Zotero 集合
  data/
    raw/         # 只读原始数据
    processed/   # 清洗、中间结果
  figures/       # 成图(matplotlib 脚本与导出 png/pdf 并列)
  drafts/        # 稿件正文 .tex / .md / .docx
  experiments/   # 运行配置、日志、指标导出(一次运行一个 run-<date>-<tag>/)
  reviews/       # 审别人的稿(paper-redteam Mode B)
  redteam/       # 自己稿的投稿前红队(paper-redteam Mode A)
  slides/        # 汇报幻灯
  .research/     # 索引与决策记录(不参与编译、不进投稿包)
```

`.research/` 里放三样东西:

- `env-report.md` — `research-env-check` 的输出快照(环境就绪矩阵)。
- `index.md` — 论文 slug、对应 refs 文件、对应 experiments run 的映射表。
- `decisions.md` — 关键决策与理由(为什么弃用某个数据集、为什么选这个检验、为什么这版图不用双 Y 轴)。

## 产物落点对照表

| 已装 skill | 产物 | 落点 |
|---|---|---|
| `deeppapernote` / `paper-analyzer` / `paper-glossary` | 精读笔记、术语表 | `papers/<slug>/` |
| `organize-wiki` / `research-memory` | 论文库的领域分层与记忆 | `papers/` 的上级库根(按其自身约定) |
| `paper-craft-skills` / `paper-deck` | HTML 长文、幻灯片图 | `papers/<slug>/` 与 `slides/` |
| `sci-extract` / `sci-download` / `sci-zotero` | 结构化抽取、PDF、BibTeX | `papers/`、`refs/` |
| `scipilot-figure-skill` / `scientific-visualization` / `figure-generation` | 数据图与生成脚本 | `figures/`(脚本与图同名并列) |
| `table-generation` | 表格(tex/csv) | `figures/tables/` |
| `labrat-*` | 运行记录、对比、复现步骤 | `experiments/run-<date>-<tag>/` |
| `paperjury` / `paper-redteam` | 审稿账本、红队报告、评审 | `drafts/`(账本)、`redteam/`、`reviews/` |
| `arxiv-paper-writer` / `paper-compilation` | LaTeX 工程 | `drafts/` |
| `sci-ppt` / `sci-html` / `beamer-academic` | pptx / 浏览器 deck / beamer PDF | `slides/` |
| `sr-screener` | 筛选记录、PRISMA 计数、Excel 日志 | `.research/screening/` |
| `bib-audit` / `citation-management` | 引文核查报告 | `.research/bib-report.md` |

## 命名规则

- 论文 slug:`<第一作者姓><年份>-<主题短语>`,全小写连字符,例如 `vaswani2017-attention`。
- 运行目录:`run-YYYYMMDD-<tag>`,`<tag>` 是能看懂的一句话缩写,不是编号。
- 图:`fig<序号>-<内容>.{png,pdf}`,序号与论文里出现顺序一致。
- 不出现空格、中文括号、`最终版`、`v2-final` 这类词;版本用 git,不用文件名。

## 新建项目的最小动作

1. 勘察现有文件,确认是空目录还是已有结构。
2. 空目录:按上表建**会被用到**的子目录,写 `.research/index.md` 的空骨架。
3. 已有结构:不重建,只在 `.research/index.md` 里把既有路径登记成"约定",后续产物按登记走。
4. 把这次确认的约定写进 `.research/decisions.md` 一条,附日期。

## 与其他 skill 的关系

- `labrat-setup` 会问配置项;本 skill 决定它把运行记录写哪。
- `deeppapernote` 默认写 Obsidian vault;若用户有 vault,`papers/` 只是链接层,不要复制两份笔记。
- 本 skill 不生成内容、不跑分析,只定位置与命名。任何内容工作交给对应的专业 skill。
