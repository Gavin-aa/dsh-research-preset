---
name: research-env-check
description: >-
  科研环境就绪自检。一条命令打出依赖矩阵:node/pnpm、python 及科学计算包
  (numpy/pandas/scipy/matplotlib/seaborn/statsmodels/openpyxl/python-docx/python-pptx/
  pymupdf)、LaTeX 工具链(pdflatex/latexmk/bibtex/pandoc)、git,以及 Zotero 本地接口和
  WANDB/OPENALEX/SEMANTIC_SCHOLAR/ZOTERO 等环境变量,并指出缺失项会卡住哪些已装 skill。
  适用:开工前体检、某个 skill 中途报缺依赖、"为什么跑不起来"、换机器后第一次使用。
---

# Research Env Check — 科研环境就绪自检

## 何时用

- 新机器 / 新会话第一次做科研任务之前。
- 某个 skill 跑到中段报 `ModuleNotFoundError`、`pdflatex: command not found` 之类错误。
- 用户问"这套东西在我这儿能用吗"。

不要用它判断代码 bug——它只探测外部依赖是否存在,不验证业务逻辑。

## 怎么跑

```bash
node scripts/probe.mjs            # 本地依赖矩阵(离线,~2s)
node scripts/probe.mjs --json     # 机器可读,便于写进 .research/env-report.md
node scripts/api-probe.mjs        # 21 个文献 API 的连通性(在线,~5s,并发 4)
node scripts/api-probe.mjs --only openalex,crossref
```

两个脚本都只用 Node 内置模块,不装任何依赖。它们在 `scripts/` 下随本 skill 一起分发;路径以加载时
给出的资源目录为准,不要假设当前工作目录就是 skill 目录。对应的斜杠命令是 `/env` 与 `/api-check`。

**PATH 不会自动生效**:任何用 winget/pip 新装的工具(pandoc、MiKTeX)只有重启 DSH 后才会被 agent 看到,
因为 Host 进程的环境变量在启动时就固化了。装完工具先重启,再跑 `/env`,否则会看到假的 MISS。

## 怎么读结果

输出三档:**OK**(存在且可用)、**MISS**(未安装)、**WARN**(装了但疑似不可用,例如
python 存在但 `import numpy` 失败)。对每个 MISS/WARN,报告要回答两件事:

1. 具体缺什么、装它的最小命令是什么(Windows 用 winget/pip,不假设有 conda)。
2. 它会卡住哪些已装 skill——这是用户真正关心的,不要只报红叉。

## 依赖 → skill 对照

| 缺失项 | 会卡住 |
|---|---|
| `python` + `numpy`/`pandas` | 几乎所有带 `scripts/*.py` 的 skill,包括 `sr-screener`、`sci-*`、`labrat-*` |
| `matplotlib`/`seaborn` | `scipilot-figure-skill`、`scientific-visualization`、`figure-generation` |
| `SciencePlots` | `scipilot-figure-skill` 的期刊风格(缺了会退化成默认样式,不致命) |
| `statsmodels`/`scipy` | `statistical-analysis`、`statistical-power` |
| `openpyxl` | `sr-screener` 的 Excel 日志(缺了只出 CSV) |
| `python-docx`/`python-pptx` | `sci-ppt`、`sci-html` 的 docx/pptx 导出 |
| `pdflatex`/`latexmk`/`bibtex` | `arxiv-paper-writer`、`beamer-academic`、`paperjury` 的编译与校验 |
| `xelatex` + `ctex` | 中文排版与中文答辩 beamer:纯 pdflatex 写中文会缺字,必须走 xelatex+ctex |
| `pandoc` | 论文格式转换、`academic-paper` 的 DOCX 输出 |
| `git` | `labrat-*` 的改动记账、`github-ops` |
| Zotero 本地接口(127.0.0.1:23119) | `sci-zotero`、`claude-zotero-skills` |
| `WANDB_API_KEY` | `labrat-compare` 的 wandb 分支(没有则退化为读 CSV) |
| `OPENALEX_MAILTO` / `UNPAYWALL_EMAIL` | `openalex`、`paper-lookup` 的礼貌池;Unpaywall 缺它会直接 422 |
| `SEMANTIC_SCHOLAR_API_KEY` | `semantic-scholar` 的 `/paper/search`:无 key 一律 429 |

## 网络与 API 的现实

`api-probe.mjs` 的判定不是看 HTTP 状态码,而是看响应里有没有真数据。它区分几类失败,报告时不要混为一谈:

- `BLOCKED`(403 + WAF 页面):本机网络被挡,换 key 也没用。例如 figshare 在当前网络 403。
- `RATE`(429):免费额度耗尽,补 key 才解决。例如 Semantic Scholar 的检索接口。
- `CONFIG`(422):参数不对。例如 Unpaywall 必须带真实邮箱,占位域会被拒。
- 同一服务不同接口可能一个通一个不通:Semantic Scholar 按 DOI 取元数据可用,检索接口不可用。
  别用一个端点的结果推断整个服务。

结论要落到"哪个 skill 受影响、怎么绕":可用替代就写替代,不可用就写不可用,不要只说"接口异常"。

`FLAKY` 是并发探测里最容易误判的一类:Node 的 fetch 与系统网络栈常常不一致(本机 `api.crossref.org`
解析到 CGNAT 地址,undici 报 fetch failed,系统 curl 2.6 秒拿到 200 / 126 万条)。脚本已经对
NET/TIMEOUT 自动重试一次并用 curl 复核,报告里照抄 `FLAKY` 的备注即可,不要升级成"接口不可用"。

## Zotero:三条读取路径,只有两条在 Zotero 运行时可用

Zotero 启动后会独占 `~/Zotero/zotero.sqlite`,直接以只读方式打开会 `database is locked`:

| 方式 | Zotero 运行时 | 说明 |
|---|---|---|
| `sqlite3` 直连 `mode=ro` | ❌ 锁定 | 只在 Zotero 关闭时可用 |
| `mode=ro&immutable=1` | ✅ 但可能读到旧数据 | 忽略 `-wal`,刚写入的条目会看不到 |
| 复制 `zotero.sqlite` + `-wal` + `-shm` 到临时目录再读 | ✅ 数据完整 | 需要最新数据的查询走这条 |
| 本地 API `http://127.0.0.1:23119/api/users/0/items` | ✅ 最稳 | 需在 Zotero 设置 → 高级里打开"允许本机其他应用与 Zotero 通信" |

新建的 Zotero 库是空的(`items` 计数为 0),API 返回 `[]` 也算正常;报告时要区分"接口通了但库是空的"
和"接口不通"。给用户补文献的入口:右键导入 .bib/RIS、拖 PDF 进窗口,或用 `sci-zotero` skill。

## 报告格式

先给一行总评(例如 `12 OK / 3 MISS / 1 WARN`),再给缺失项表格,最后给一段"最小修复清单"
按影响面从大到小排序。不要把 40 行原始探测结果直接贴给用户——那是脚本的 `--json` 输出该干的事。

如果用户只是问某个具体 skill 能不能用,只报它那几行依赖,不要输出整张矩阵。

## 边界

- 不自动安装任何东西。给出命令,由用户决定。
- 不探测网络可达性(那属于具体 skill 的运行时问题),只探测本地依赖与已配置的凭据环境变量。
- 凭据只报告"是否已设置",绝不回显值。
