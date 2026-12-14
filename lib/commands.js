/**
 * Agent-scoped slash commands for the 科研模式 preset.
 *
 * Three commands, all mounted only inside a `research` session:
 *   /env           run research-env-check's probe and print the readiness matrix
 *   /paper-status  inventory a research workspace (papers/refs/data/figures/...)
 *   /bib-check     queue a pre-submission citation audit for the agent to run
 *
 * Registration is programmatic (`ctx.commands.register`), so this is the only way
 * to give the preset custom slash commands. Nothing here may throw during
 * activation: a failing child row would mark the whole preset unusable, so every
 * uncertain step (module resolution, spawn, agent submission) degrades to an
 * error *result* instead of an exception.
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/** Cordis plugin name shown in Loader diagnostics. */
export const name = 'research-commands'

/** The human command registry must exist, or this row stays dormant. */
export const inject = ['commands']

const dshHome = () => process.env.DSH_HOME ?? join(process.env.USERPROFILE ?? process.env.HOME ?? '.', '.dsh')

/** The workspace layout documented by the `research-workspace` skill. */
const LAYOUT = [
  ['papers', '论文卡片与精读笔记'],
  ['refs', 'PDF / .bib / RIS'],
  ['data/raw', '原始数据(只读)'],
  ['data/processed', '清洗与中间结果'],
  ['figures', '成图'],
  ['drafts', '稿件正文'],
  ['experiments', '运行记录'],
  ['reviews', '他人稿件评审'],
  ['redteam', '投稿前红队'],
  ['slides', '汇报幻灯'],
  ['.research', '索引与决策记录'],
]

/** Count files one and two levels deep without walking huge trees. */
function countFiles(dir, depth = 2) {
  let count = 0
  let bytes = 0
  const visit = (current, level) => {
    let entries
    try { entries = readdirSync(current, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const path = join(current, entry.name)
      if (entry.isDirectory()) {
        if (level < depth && !entry.name.startsWith('.')) visit(path, level + 1)
      } else {
        try { bytes += statSync(path).size } catch {}
        count++
      }
    }
  }
  visit(dir, 1)
  return { count, bytes }
}

/** Resolve `@deepseek-ai/dsh-llm` from the running installation. */
let llmPromise
function loadLlm() {
  if (llmPromise) return llmPromise
  llmPromise = (async () => {
    for (const base of [process.env.DSH_INSTALL_DIR, process.env.DSH_PROFILE_DIR].filter(Boolean)) {
      try {
        const require = createRequire(join(base, 'package.json'))
        const file = require.resolve('@deepseek-ai/dsh-llm')
        return await import(pathToFileURL(file).href)
      } catch {}
    }
    return null
  })()
  return llmPromise
}

/** Locate a script shipped by the research-env-check skill. */
function skillScript(name, config, key) {
  if (typeof config[key] === 'string' && config[key].trim()) return config[key].trim()
  return join(dshHome(), 'skills-research', 'research-env-check', 'scripts', name)
}

/** Run one probe script through the same executable that hosts DSH. */
function runScript(script, label, timeoutMs) {
  if (!existsSync(script)) {
    return { kind: 'error', text: `找不到${label}脚本:${script}\n可以从 ${join(dshHome(), 'skills-research')} 重新安装 research-env-check。` }
  }
  const result = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    timeout: timeoutMs,
    windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  const stdout = (result.stdout ?? '').trim()
  const stderr = (result.stderr ?? '').trim()
  if (result.error) return { kind: 'error', text: `${label}脚本执行失败:${String(result.error.message ?? result.error)}` }
  if (stdout === '') return { kind: 'error', text: `${label}脚本没有输出。stderr:${stderr.slice(0, 800) || '(空)'}` }
  return { kind: result.status === 0 ? 'success' : 'error', text: stdout }
}

/** `/env` — run the shipped dependency probe and return its human-readable matrix. */
export function runEnv(config) {
  return runScript(skillScript('probe.mjs', config, 'probeScript'), '环境自检', 90_000)
}

/** `/api-check` — probe the scholarly APIs the research skills call. */
export function runApiCheck(config) {
  return runScript(skillScript('api-probe.mjs', config, 'apiProbeScript'), 'API 探测', 240_000)
}

/** `/paper-status` — inventory one research workspace. */
export function runStatus(config, rawInput) {
  const target = rawInput.trim() || config.defaultWorkspace || process.cwd()
  const dir = resolve(target)
  if (!existsSync(dir)) return { kind: 'error', text: `目录不存在:${dir}\n用法:/paper-status [工作区绝对路径]` }

  const lines = [`科研工作区:${dir}`, '']
  let found = 0
  for (const [rel, label] of LAYOUT) {
    const path = join(dir, ...rel.split('/'))
    if (!existsSync(path)) { lines.push(`  --   ${rel.padEnd(16)} ${label}(未创建)`); continue }
    const { count, bytes } = countFiles(path)
    const size = bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`
    lines.push(`  ok   ${rel.padEnd(16)} ${count} 个文件, ${size}`)
    found++
  }

  const drafts = join(dir, 'drafts')
  if (existsSync(drafts)) {
    const tex = readdirSync(drafts).filter((n) => n.endsWith('.tex')).length
    const bib = existsSync(join(dir, 'refs')) ? readdirSync(join(dir, 'refs')).filter((n) => n.endsWith('.bib')).length : 0
    lines.push('', `稿件:.tex ${tex} 个;参考文献 .bib ${bib} 个`)
  }

  if (found === 0) {
    lines.push('', '这个目录看起来还不是科研工作区。可以让 agent 按 research-workspace 的约定初始化,或给一个已有工作区的路径。')
  }
  return { kind: 'success', text: lines.join('\n') }
}

/** `/bib-check` — queue a citation audit as a normal agent task. */
export async function runBibCheck(config, invocation) {
  const target = invocation.rawInput.trim()
  const scope = target || '(自动发现当前工作区 drafts/ 下的 .tex 与 refs/ 下的 .bib)'
  const prompt = [
    '请做一次投稿前的引文审计,目标:', scope, '',
    '步骤:',
    '1. 用 bib-audit 逐条核 DOI 是否真实存在、期刊/会议是否对得上、作者年份页码是否与数据库一致,列出可疑条目与修正建议。',
    '2. 用 citation-management 检查格式一致性与缺失字段。',
    '3. 把结论写到 .research/bib-report.md(目录不存在就按 research-workspace 的约定创建)。',
    '铁律:查不到的写"未核验",不要猜测,也不要编造替代文献。',
  ].join('\n')

  const llm = await loadLlm()
  if (typeof llm?.createUserMessage !== 'function') {
    return {
      kind: 'error',
      text: `无法排入任务(找不到 @deepseek-ai/dsh-llm)。请直接在对话里说:"用 bib-audit 审计这份参考文献:${scope}"`,
    }
  }
  const followup = invocation.agent?.followup
  if (typeof followup !== 'function') {
    return { kind: 'error', text: `当前 agent 不支持排入任务。请直接在对话里说:"用 bib-audit 审计:${scope}"` }
  }
  followup.call(invocation.agent, llm.createUserMessage({
    content: [{ type: 'text', text: prompt }],
    source: { kind: 'user' },
  }))
  return { kind: 'success', text: `已排入引文审计任务:${scope}\n下一步 agent 会调用 bib-audit 与 citation-management,结果写入 .research/bib-report.md。` }
}

/**
 * Register the three commands in this agent's scope.
 * @param ctx - preset-scoped Cordis context carrying the command registry.
 * @param config - row config from the preset declaration.
 */
export function apply(ctx, config = {}) {
  const settings = {
    probeScript: typeof config.probeScript === 'string' && config.probeScript.trim() ? config.probeScript.trim() : undefined,
    apiProbeScript: typeof config.apiProbeScript === 'string' && config.apiProbeScript.trim() ? config.apiProbeScript.trim() : undefined,
    defaultWorkspace: typeof config.defaultWorkspace === 'string' && config.defaultWorkspace.trim() ? config.defaultWorkspace.trim() : undefined,
  }

  const guard = (label, run) => async (invocation) => {
    try {
      return await run(invocation)
    } catch (error) {
      try { ctx.logger?.warn?.(`research-commands ${label}: ${String(error)}`) } catch {}
      return { kind: 'error', text: `${label} 执行失败:${String(error?.message ?? error)}` }
    }
  }

  ctx.effect(function* () {
    yield ctx.commands.register({
      name: 'env',
      description: '科研环境自检:依赖矩阵与缺失项',
      handler: guard('/env', () => runEnv(settings)),
    })
    yield ctx.commands.register({
      name: 'api-check',
      description: '文献 API 连通性探测:OpenAlex/Crossref/PubMed 等 21 个端点',
      handler: guard('/api-check', () => runApiCheck(settings)),
    })
    yield ctx.commands.register({
      name: 'paper-status',
      description: '科研工作区清点:papers/refs/data/figures/drafts 等目录状态',
      input: { hint: '[工作区绝对路径]' },
      handler: guard('/paper-status', (invocation) => runStatus(settings, invocation.rawInput ?? '')),
    })
    yield ctx.commands.register({
      name: 'bib-check',
      description: '投稿前引文审计:bib-audit + citation-management',
      input: { hint: '[.bib 或 .tex 路径]' },
      handler: guard('/bib-check', (invocation) => runBibCheck(settings, invocation)),
    })
  }, 'research-commands lifecycle')
}
