#!/usr/bin/env node
// Research environment probe: dependency-free, read-only, ~1s.
// Usage: node probe.mjs [--json]
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const rows = []
const add = (group, name, status, detail = '') => rows.push({ group, name, status, detail })

/**
 * On Windows `npm`/`pnpm` are `.cmd` shims that spawnSync cannot resolve without a
 * shell. Try the bare name first, then the usual extensions.
 */
function run(command, args, opts) {
  const comspec = process.env.ComSpec || 'cmd.exe'
  const candidates = process.platform === 'win32' && !/\.[a-z0-9]+$/i.test(command)
    ? [
        { cmd: command, args },
        { cmd: `${command}.exe`, args },
        // `.cmd` shims cannot be spawned directly on Windows; go through cmd.exe.
        { cmd: comspec, args: ['/d', '/s', '/c', `${command}.cmd`, ...args] },
      ]
    : [{ cmd: command, args }]
  let last
  for (const candidate of candidates) {
    last = spawnOnce(candidate.cmd, candidate.args, opts)
    if (last.ok || !last.spawnFailed) return last
  }
  return last
}

/** Run a command; return { ok, text }. Never throws, never inherits stdio. */
function spawnOnce(command, args, opts = {}) {
  try {
    const r = spawnSync(command, args, {
      encoding: 'utf8',
      timeout: opts.timeout ?? 6000,
      windowsHide: true,
      shell: false,
      env: { ...process.env, ...(opts.env ?? {}) },
    })
    if (r.error) return { ok: false, text: String(r.error.message ?? r.error), spawnFailed: true }
    const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim()
    return { ok: r.status === 0, text, status: r.status }
  } catch (error) {
    return { ok: false, text: String(error?.message ?? error) }
  }
}

const firstLine = (s) => (s ? s.split(/\r?\n/)[0].slice(0, 120) : '')

// ---- runtime ----
add('runtime', 'node', 'OK', process.version)
for (const [name, cmd, args] of [
  ['pnpm', 'pnpm', ['--version']],
  ['git', 'git', ['--version']],
  ['npm', 'npm', ['--version']],
]) {
  const r = run(cmd, args)
  add('runtime', name, r.ok ? 'OK' : 'MISS', firstLine(r.text))
}

// ---- python ----
const pythonCandidates = process.platform === 'win32'
  ? [['python', ['--version']], ['py', ['-3', '--version']], ['python3', ['--version']]]
  : [['python3', ['--version']], ['python', ['--version']]]

let python = undefined
for (const [cmd, args] of pythonCandidates) {
  const r = run(cmd, args)
  if (r.ok && /Python 3\./i.test(r.text)) { python = { cmd, args: cmd === 'py' ? ['-3'] : [] , version: firstLine(r.text) }; break }
  if (r.ok) { python = { cmd, args: cmd === 'py' ? ['-3'] : [], version: firstLine(r.text) }; break }
}
add('python', 'interpreter', python ? 'OK' : 'MISS', python ? `${python.cmd}: ${python.version}` : '未找到可用的 python 3')

const PY_PACKAGES = [
  ['numpy', '几乎所有带 scripts/*.py 的 skill'],
  ['pandas', 'sci-extract / sr-screener / labrat-*'],
  ['scipy', 'statistical-analysis / statistical-power'],
  ['statsmodels', 'statistical-analysis'],
  ['matplotlib', 'scipilot-figure-skill / scientific-visualization'],
  ['seaborn', 'scipilot-figure-skill / figure-generation'],
  ['scienceplots', 'scipilot-figure-skill 期刊风格(缺了退化为默认样式)'],
  ['openpyxl', 'sr-screener 的 Excel 日志(缺了只出 CSV)'],
  ['docx', 'sci-ppt / sci-html 的 docx 导出(python-docx)'],
  ['pptx', 'sci-ppt 的 pptx 导出(python-pptx)'],
  ['fitz', 'PDF 解析(pymupdf),sci-extract / paper-analyzer'],
]

if (python) {
  const code = [
    'import importlib, json, sys',
    'names = json.loads(sys.argv[1])',
    'out = {}',
    'for n in names:',
    '    try:',
    '        m = importlib.import_module(n)',
    '        out[n] = getattr(m, "__version__", "ok")',
    '    except Exception as e:',
    '        out[n] = "MISS:" + type(e).__name__',
    'print(json.dumps(out))',
  ].join('\n')
  const r = run(python.cmd, [...python.args, '-c', code, JSON.stringify(PY_PACKAGES.map((p) => p[0]))], { timeout: 20000 })
  let parsed
  try { parsed = JSON.parse(r.text.split(/\r?\n/).filter((l) => l.startsWith('{')).pop() ?? '{}') } catch { parsed = {} }
  for (const [pkg, affects] of PY_PACKAGES) {
    const value = parsed[pkg]
    if (typeof value === 'string' && !value.startsWith('MISS:')) add('python', pkg, 'OK', value)
    else if (typeof value === 'string') add('python', pkg, 'MISS', affects)
    else add('python', pkg, 'WARN', `无法判定(探测输出缺失) — ${affects}`)
  }
} else {
  for (const [pkg, affects] of PY_PACKAGES) add('python', pkg, 'MISS', affects)
}

// ---- toolchain ----
// `latexmk --version` starts a Perl wrapper that can block forever on a fresh
// MiKTeX install, so latexmk is located on PATH instead of executed.
function locateOnPath(binary) {
  const locator = process.platform === 'win32' ? ['where.exe', [binary]] : ['sh', ['-c', `command -v ${binary}`]]
  const r = run(locator[0], locator[1], { timeout: 5000 })
  const first = r.text.split(/\r?\n/).find((l) => l.trim() !== '' && !l.startsWith('INFO:'))
  return first ? { ok: true, text: first.trim() } : { ok: false, text: '' }
}

for (const [name, cmd, args, affects] of [
  ['pdflatex', 'pdflatex', ['--version'], 'arxiv-paper-writer / beamer-academic / paperjury 编译'],
  ['bibtex', 'bibtex', ['--version'], '参考文献编译与校验'],
  ['pandoc', 'pandoc', ['--version'], '格式转换、DOCX 输出'],
]) {
  const r = run(cmd, args)
  add('toolchain', name, r.ok ? 'OK' : 'MISS', r.ok ? firstLine(r.text) : affects)
}
const latexmk = locateOnPath('latexmk')
add('toolchain', 'latexmk', latexmk.ok ? 'OK' : 'MISS', latexmk.ok ? latexmk.text : 'LaTeX 自动编译(存在即记 OK,不执行以免阻塞)')

// Chinese output needs a Unicode engine plus ctex; report the engine separately.
const xelatex = run('xelatex', ['--version'])
add('toolchain', 'xelatex', xelatex.ok ? 'OK' : 'MISS', xelatex.ok ? firstLine(xelatex.text) : '中文 LaTeX(beamer-academic 的中文答辩稿需要 xelatex+ctex)')

// ---- services ----
async function probeZotero() {
  const url = 'http://127.0.0.1:23119/api/users/0/items?limit=1'
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) })
    return res.ok ? { status: 'OK', detail: `本地接口 ${res.status}` } : { status: 'WARN', detail: `端口在但返回 ${res.status}` }
  } catch {
    return { status: 'MISS', detail: 'Zotero 未运行或无本地 API(sci-zotero / claude-zotero-skills 需要)' }
  }
}
const zotero = await probeZotero()
add('service', 'zotero-local-api', zotero.status, zotero.detail)

// ---- credentials (presence only, never values) ----
for (const [name, affects] of [
  ['WANDB_API_KEY', 'labrat-compare 的 wandb 分支(没有则退化读 CSV)'],
  ['OPENALEX_MAILTO', 'openalex / paper-lookup 的礼貌池'],
  ['SEMANTIC_SCHOLAR_API_KEY', 'semantic-scholar 的限流表现'],
  ['ZOTERO_API_KEY', 'claude-zotero-skills 的云端同步'],
]) {
  const set = typeof process.env[name] === 'string' && process.env[name].trim() !== ''
  add('credential', name, set ? 'OK' : 'MISS', set ? '已设置(值不显示)' : affects)
}

// ---- report ----
const json = process.argv.includes('--json')
const counts = rows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {})

if (json) {
  console.log(JSON.stringify({ generatedAt: new Date().toISOString(), platform: process.platform, counts, rows }, null, 2))
  process.exit(0)
}

const label = { OK: ' OK ', MISS: 'MISS', WARN: 'WARN' }
console.log(`research-env-check  ${new Date().toISOString()}  ${process.platform}  ${process.arch}`)
console.log(`总评: ${counts.OK ?? 0} OK / ${counts.MISS ?? 0} MISS / ${counts.WARN ?? 0} WARN\n`)
let group = ''
for (const row of rows) {
  if (row.group !== group) { group = row.group; console.log(`[${group}]`) }
  console.log(`  ${label[row.status] ?? row.status}  ${row.name.padEnd(26)} ${row.detail}`)
}
const missing = rows.filter((r) => r.status !== 'OK')
if (missing.length > 0) {
  console.log('\n最小修复清单(按影响面排序):')
  for (const row of missing) console.log(`  - ${row.name}: ${row.detail}`)
}
