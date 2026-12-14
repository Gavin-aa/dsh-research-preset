#!/usr/bin/env node
// Refresh the research skill set from manifest.json, pinning each upstream commit.
//
//   node scripts/sync-skills.mjs                 # sync every entry
//   node scripts/sync-skills.mjs --only bib-audit
//   node scripts/sync-skills.mjs --dry-run
//   node scripts/sync-skills.mjs --pin           # record HEAD SHAs, copy nothing
//
// A skill directory is one level deep (<root>/<name>/SKILL.md) because
// @deepseek-ai/dsh-skill-filesystem discovers nothing deeper. Upstream layouts
// therefore get flattened by `path`, and a renamed skill gets its frontmatter
// `name` rewritten so the provider accepts it.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, cpSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const bundleRoot = resolve(here, '..')
const manifestPath = join(bundleRoot, 'manifest.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

const SKIP = new Set(['.git', '.github', 'tests', 'samples', 'node_modules'])

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
function homePath(p) {
  if (!p) return p
  if (p.startsWith('~')) return join(process.env.USERPROFILE ?? process.env.HOME ?? '', p.slice(1))
  if (p.startsWith('$DSH_HOME')) return join(process.env.DSH_HOME ?? '', p.slice('$DSH_HOME'.length))
  return p
}
function git(args, cwd) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${(r.stderr || r.stdout || '').trim().split('\n')[0]}`)
  return (r.stdout ?? '').trim()
}

const root = resolve(homePath(arg('--root', manifest.skillsRoot)))
const cache = resolve(homePath(arg('--cache', '~/.dsh/.research-skill-cache')))
const only = arg('--only', undefined)
const dryRun = process.argv.includes('--dry-run')
const pinOnly = process.argv.includes('--pin')

/** Clone or fast-forward one repository at its pinned commit. */
function prepareRepo(entry) {
  const dir = join(cache, basename(entry.repo.replace(/\.git$/, '')))
  const want = entry.commit
  const target = want ?? 'HEAD'
  if (!existsSync(join(dir, '.git'))) {
    if (dryRun) return dir
    mkdirSync(dir, { recursive: true })
    git(['init', '-q'], dir)
    git(['remote', 'add', 'origin', entry.repo], dir)
    git(['fetch', '--depth', '1', 'origin', target], dir)
    git(['checkout', '-q', 'FETCH_HEAD'], dir)
    return dir
  }
  if (!pinOnly) {
    if (dryRun) return dir
    git(['fetch', '--depth', '1', 'origin', target], dir)
    git(['checkout', '-q', 'FETCH_HEAD'], dir)
  }
  return dir
}

/** Rewrite only the frontmatter `name:` line so it matches the directory. */
function renameFrontmatter(file, name) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  for (let i = 0; i < Math.min(40, lines.length); i++) {
    if (/^name:/.test(lines[i])) {
      if (lines[i].replace(/^name:\s*/, '').trim().replace(/^['"]|['"]$/g, '') === name) return false
      lines[i] = `name: ${name}`
      writeFileSync(file, lines.join('\n'))
      return true
    }
  }
  throw new Error(`${file}: no frontmatter name to rewrite`)
}

/** Copy a skill that ships inside this bundle (`skills/<name>`) instead of from an upstream repo. */
function copyLocal(entry) {
  const from = join(bundleRoot, 'skills', entry.name)
  const to = join(root, entry.name)
  if (!existsSync(from)) throw new Error(`bundled local skill missing: skills/${entry.name}`)
  if (dryRun) return { action: 'would copy (bundled)', to }
  if (existsSync(to)) rmSync(to, { recursive: true, force: true })
  cpSync(from, to, { recursive: true })
  return { action: 'copied (bundled)', to }
}

function copyEntry(entry) {
  const repoDir = prepareRepo(entry)
  const from = join(repoDir, entry.path)
  const to = join(root, entry.name)
  if (dryRun) return { action: existsSync(from) ? 'would copy' : 'would clone + copy', to }
  if (!existsSync(from)) throw new Error(`upstream path missing: ${entry.path} in ${entry.repo}`)

  if (existsSync(to)) rmSync(to, { recursive: true, force: true })
  mkdirSync(to, { recursive: true })

  const isFile = statSync(from).isFile()
  if (isFile) {
    cpSync(from, join(to, 'SKILL.md'))
  } else {
    for (const child of readdirSync(from, { withFileTypes: true })) {
      if (SKIP.has(child.name)) continue
      cpSync(join(from, child.name), join(to, child.name), { recursive: true })
    }
    if (!existsSync(join(to, 'SKILL.md'))) throw new Error(`${entry.name}: upstream ${entry.path} has no SKILL.md`)
  }
  const renamed = renameFrontmatter(join(to, 'SKILL.md'), entry.name)
  return { action: renamed ? 'copied + renamed frontmatter' : 'copied', to }
}

const isLocal = (entry) => typeof entry.repo !== 'string' || entry.repo.length === 0
const targets = (manifest.skills ?? []).filter((entry) => {
  if (only) return entry.name === only && !isLocal(entry)
  return !isLocal(entry)
})
const localTargets = (manifest.skills ?? []).filter((entry) => {
  if (only) return entry.name === only && isLocal(entry)
  return isLocal(entry)
})
if (targets.length === 0 && localTargets.length === 0) {
  console.error(only ? `no manifest entry named "${only}"` : 'manifest.json lists no skills')
  process.exit(2)
}

console.log(`root:   ${root}`)
console.log(`cache:  ${cache}`)
console.log(`mode:   ${pinOnly ? 'pin only' : dryRun ? 'dry run' : 'sync'}`)
if (!dryRun && !pinOnly) mkdirSync(root, { recursive: true })

let failures = 0
let changed = 0

// Entries with no `repo` are skills this package ships itself (`skills/<name>`): copy them
// in too, so a fresh clone produces the whole catalog and not just the upstream part.
for (const entry of localTargets) {
  try {
    const result = copyLocal(entry)
    console.log(`ok   ${entry.name.padEnd(26)} ${result.action}`)
  } catch (error) {
    failures++
    console.log(`FAIL ${entry.name}: ${error.message}`)
  }
}

const byRepo = new Map()
for (const entry of targets) {
  if (!byRepo.has(entry.repo)) byRepo.set(entry.repo, [])
  byRepo.get(entry.repo).push(entry)
}

for (const [repo, entries] of byRepo) {
  let repoDir
  try {
    repoDir = prepareRepo(entries[0])
  } catch (error) {
    console.log(`FAIL ${repo}: ${error.message}`)
    failures += entries.length
    continue
  }
  let sha = null
  try { sha = dryRun ? null : git(['rev-parse', 'HEAD'], repoDir) } catch {}
  for (const entry of entries) {
    try {
      const result = copyEntry({ ...entry, commit: pinOnly ? entry.commit : sha ?? entry.commit })
      if (!dryRun && !pinOnly && sha && entry.commit !== sha) { entry.commit = sha; changed++ }
      console.log(`ok   ${entry.name.padEnd(26)} ${result.action}`)
    } catch (error) {
      failures++
      console.log(`FAIL ${entry.name}: ${error.message}`)
    }
  }
}

if (!dryRun) writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
if (changed > 0) console.log(`\npinned ${changed} commit(s) in manifest.json`)
if (failures > 0) {
  console.log(`\n${failures} failure(s) — run scripts/validate-skills.mjs before trusting the catalog`)
  process.exit(1)
}
if (!dryRun && !pinOnly) console.log('\nnow run: node scripts/validate-skills.mjs')
