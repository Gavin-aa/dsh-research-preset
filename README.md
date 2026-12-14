# dsh-research-preset — 科研模式

DSH bundle declaring the **科研模式** agent preset (`id: research`, `order: 6`).

- Tool set, subagent routes, compaction: same rows as the shipped `standard` preset.
- Skill roots: the preset package's bundled skills (`dsh-doc`) **plus** `<dshHome>/skills-research` — 59 skills.
- Persona carries an explicit **skill routing map** (14 routing lines) because 59 skills with heavy capability overlap route badly without one.
- Three agent-scoped slash commands: `/env`, `/paper-status`, `/bib-check`.
- `manifest.json` + `scripts/sync-skills.mjs` + `scripts/validate-skills.mjs` keep the set reproducible and verifiable.

Other presets (`standard`, `ptc`, `minimal`, `cordis`) are untouched: the research skills are only visible
inside a session started with 科研模式, because the extra directory is declared only in this preset's
`skill-filesystem.customSkillDirs`.

## Slash commands

| Command | What it does | Needs |
|---|---|---|
| `/env` | runs `research-env-check/scripts/probe.mjs` through the Host and prints the readiness matrix | nothing |
| `/api-check` | runs `api-probe.mjs`: 21 scholarly endpoints, verdicts computed from payload not status code | network, ~5 s |
| `/paper-status [dir]` | inventories a workspace (`papers/`, `refs/`, `data/`, `figures/`, `drafts/`, `experiments/`, …) with file counts and sizes | nothing |
| `/bib-check [path]` | queues a pre-submission citation audit (`bib-audit` + `citation-management`, writes `.research/bib-report.md`) as a normal agent task | `@deepseek-ai/dsh-llm` resolvable from the running install (degrades to an error message with a copy-paste fallback) |

They are registered by `lib/commands.js` via `ctx.commands.register()` inside the preset's agent scope, so
they exist only in 科研模式 sessions and cannot collide with `/compact`, `/goal`, `/feedback`.

## Where the skills live

`<dshHome>/skills-research/<skill-name>/SKILL.md` — 59 bundles, 13.1 MB.

`@deepseek-ai/dsh-skill-filesystem` discovers exactly one level deep (`<root>/<name>/SKILL.md`), so every
skill is flattened into its own directory, the frontmatter `name` is rewritten to match the directory where
they differed (`labrat` → `labrat-*`), and two flat upstream `.md` files were turned into directory bundles.

## Provenance

Source article: 《科研 Skill 从夯到拉》 (2026-11-20, 56 候选 / 32 实测)
<https://zhuanlan.zhihu.com/p/2107214342529865658> · fuller original:
<https://jia.baoyu2023.top/archives/ke-yan-skill-cong-hang-dao-la-chun-zhu-guan>
Tier order: 🏆 夯爆了 > 🥇 顶级 > 🥈 人上人 > 🥉 NPC > 💀 拉完了. `manifest.json` is the machine-readable
record (repo, upstream path, tier, stars, commit) — this table is the human summary.

| Tier | Repo | Stars | Installed |
|---|---|---|---|
| 夯爆了 | 917Dhj/DeepPaperNote | 1,376 | 4: `deeppapernote`, `organize-wiki`, `paper-glossary`, `research-memory` |
| 夯爆了 | zsyggg/paper-craft-skills | 1,497 | 3: `paper-analyzer`, `paper-comic`, `paper-deck` |
| 夯爆了 | Imbad0202/academic-research-skills | 57,388 | only `sr-screener` — `academic-paper`, `academic-paper-reviewer`, `academic-pipeline`, `deep-research` are already in `~/.dsh/skills` |
| 夯爆了 | K-Dense-AI/scientific-agent-skills | 57,632 | 15 of 177: writing/critical-thinking/brainstorming/visualization/schematics/statistical-analysis/statistical-power/experimental-design/hypothesis-generation/peer-review/citation-management/paper-lookup/research-grants/uncertainty-and-units/scholar-evaluation |
| 顶级 | ShZhao27208/Aut_Sci_Write | 220 | all 9 `sci-*` |
| 顶级 | AIScientists-Dev/academic-humanizer | 5,475 | `academic-humanizer` |
| 顶级 | K-Dense-AI/claude-scientific-writer | 2,581 | **none** — 26 skills are the same K-Dense skills already installed above; its only extras (`docx`/`pdf`/`pptx`/`xlsx`) are covered by DSH's `office` skill |
| 顶级 | Haojae/scipilot-figure-skill | 2,851 | `scipilot-figure-skill` |
| 顶级 | fcakyon/labrat | 466 | 6 of 11: `labrat-setup/-reproduce/-launch/-debug/-compare/-paper-check` |
| 顶级 | appautomaton/latex-arxiv-SKILL | 487 | 2 of 4: `arxiv-paper-writer`, `latex-rhythm-refiner` |
| 顶级 | lingzhi227/agent-research-skills | 469 | 9 of 31 (search → planning → compile → self-review → rebuttal → figure/slide/table) |
| 顶级 | Spark-To-Paper-Skills/paperjury | 1,222 | `paperjury` |
| 顶级 | xf686/Meet-Reviewer-2 | 48 | `paper-redteam` |
| 人上人 | yilunzhao/bib-audit | 7 | `bib-audit` — 破格补的缺口:投稿前查假文献/假 DOI |
| 人上人 | dougwyu/claude-zotero-skills | 48 | `zotero`, `zotero-notes-import` — 补 Zotero 连接器缺口 |
| 人上人 | Faust-Donf/beamer-academic | 338 | `beamer-academic` — 中文答辩 Beamer |
| local | — | — | `research-workspace`, `research-env-check`(本预设自建) |

### Deliberate omissions

- The two giant suites ship 177 and 80 skills; installing them whole adds ~250 catalog entries that are
  re-sent with every request. Only the research-core skills were taken — add more by appending to
  `manifest.json` and running `scripts/sync-skills.mjs --only <name>`.
- Skills whose name already exists in `~/.dsh/skills` are skipped rather than shadowed: the `custom` root
  (rank 300) outranks the user root (rank 400), so a same-name copy would silently replace the user's own.
- `claude-zotero-skills/manuscript-audit-skill.md` is not installed: it overlaps `labrat-paper-check` +
  `paperjury` and hard-requires Claude Code (`uv run litmap`).
- 🥈 人上人 and below are otherwise not installed (`claude-zotero-skills`'s third skill, `paper-plot-skills`,
  `slr-prisma`, `beamer-skill`, …).

## Scripts

```bash
node scripts/validate-skills.mjs            # discovery rules + catalog cost; exits 1 on any problem
node scripts/validate-skills.mjs --also ~/.dsh/skills   # cross-root shadowing check
node scripts/sync-skills.mjs --dry-run      # what would be re-fetched
node scripts/sync-skills.mjs --only bib-audit
node scripts/sync-skills.mjs                # refresh all, pin commit SHAs into manifest.json
```

`validate-skills.mjs` encodes what the provider actually enforces: kebab-case `name`, `name` == directory,
non-empty `description`, ≤500 chars (beyond that the catalog truncates mid-sentence), no cross-root
collisions. Two upstream skills shipped invalid YAML frontmatter (`organize-wiki`, `paperjury`) and would
have been dropped silently — that is what this script exists for.

`commit: null` in `manifest.json` means the 2026-12-04 first batch was copied from a shallow clone whose SHA
was not recorded; the next `sync-skills.mjs` run pins it.

## Caveats

- **Environment (verified 2026-12-04)**: MiKTeX 25.12 (`pdflatex` 4.23, `bibtex`, `latexmk`, `xelatex` 4.16),
  pandoc 3.14 and **Zotero 10.0.8** are installed. A real `pdflatex → bibtex → pdflatex ×2` cycle and an
  `xelatex + ctex` Chinese document both compile clean. Zotero's local API is enabled
  (`extensions.zotero.httpServer.localAPI.enabled`) and answers `200` on `127.0.0.1:23119/api/users/0/items`.
  **PATH and new credentials only reach the agent after a DSH restart** — the Host process captured its
  environment at launch, so `/env` keeps reporting MISS until you restart.
- **The Zotero library is empty** (`items = 0`, API returns `[]`): import a `.bib`/RIS or drag PDFs in before
  `zotero` / `bib-audit` / `sci-zotero` can do anything useful.
- **Reading `zotero.sqlite` while Zotero runs**: a direct `mode=ro` open fails with `database is locked`;
  use the local API, `immutable=1` (may be stale), or copy the db + `-wal` + `-shm` to a temp dir first.
- **Chinese LaTeX needs xelatex + ctex**, not pdflatex; MiKTeX downloads CTAN packages on demand
  (`[MPM]AutoInstall=1` is set).
- **Credentials**: `OPENALEX_MAILTO` / `UNPAYWALL_EMAIL` / `CROSSREF_MAILTO` are set to the user's address
  (Unpaywall went 422 → 200 once a real email replaced the placeholder). Still unset: `SEMANTIC_SCHOLAR_API_KEY`
  (its `/paper/search` returns 429 without one; DOI lookups work), `WANDB_API_KEY`, `ZOTERO_API_KEY`.
- **figshare's API is blocked from this network** (403 from a WAF page, browser UA does not help).
- **Network flakiness is not an outage**: `api-probe.mjs` retries NET/TIMEOUT once and re-checks with the
  system `curl`; `api.crossref.org` fails in Node's fetch while curl answers 200 / 1.26M records.
- `zotero` / `zotero-notes-import` come from a Claude-Code-oriented repo: the `uv run litmap` semantic-search
  path will not work in DSH, while the SQLite query and the Zotero Web-API note import do.
- `labrat-setup` sets `disable-model-invocation: true`, so the model will not see it; it stays user-invocable.
- Changing this preset only affects sessions started afterwards; the preset declares a plugin outside the
  Host plugin list, so plugin-manager changes report `restart-required`.
- Licenses: `zhihu-cli` (installed separately as a CLI + skill) is AGPL-3.0; ARS upstream is CC BY-NC 4.0.
  Private self-use is fine; check before sharing this preset or its skill directory.
