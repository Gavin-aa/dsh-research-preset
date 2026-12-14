#!/usr/bin/env node
// Validate every skill one level under a skills root against the rules
// @deepseek-ai/dsh-skill-filesystem actually enforces. A skill that fails here
// is dropped from the model catalog with only a host-side warning, so this is
// the difference between "installed" and "visible".
//
//   node scripts/validate-skills.mjs
//   node scripts/validate-skills.mjs --root ~/.dsh/skills-research --max 500
//   node scripts/validate-skills.mjs --also ~/.dsh/skills      # cross-root name collisions
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const here = dirname(fileURLToPath(import.meta.url))
const bundleRoot = resolve(here, '..')
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Load js-yaml from wherever this installation keeps it. */
function loadYaml() {
  const bases = [join(bundleRoot, 'package.json'), process.env.DSH_INSTALL_DIR, process.env.DSH_PROFILE_DIR, join(process.cwd(), 'package.json')]
  try { return createRequire(import.meta.url)('js-yaml') } catch {}
  for (const base of bases) {
    if (!base) continue
    try { return createRequire(base)('js-yaml') } catch {}
  }
  console.error('validate-skills: js-yaml not found; set DSH_INSTALL_DIR or run from a DSH installation')
  process.exit(2)
}
const yaml = loadYaml()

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

const manifestPath = join(bundleRoot, 'manifest.json')
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { skillsRoot: '~/.dsh/skills-research' }
const root = resolve(homePath(arg('--root', manifest.skillsRoot)))
const maxDescription = Number(arg('--max', '500'))
const also = process.argv.includes('--also') ? resolve(homePath(arg('--also', ''))) : undefined

if (!existsSync(root)) {
  console.error(`validate-skills: root not found: ${root}`)
  process.exit(2)
}

const problems = []
let ok = 0
const seen = new Map()

for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const name = entry.name
  const file = join(root, name, 'SKILL.md')
  if (!existsSync(file)) {
    // A flat <name>.md skill at the root is also legal; only a stray directory
    // without SKILL.md is a real problem.
    problems.push(`${name}: directory without SKILL.md`)
    continue
  }
  const text = readFileSync(file, 'utf8')
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!match) { problems.push(`${name}: no YAML frontmatter`); continue }

  let fm
  try { fm = yaml.load(match[1]) } catch (error) { problems.push(`${name}: frontmatter YAML error — ${String(error.message).split('\n')[0]}`); continue }
  if (fm === null || typeof fm !== 'object') { problems.push(`${name}: frontmatter is not a mapping`); continue }
  if (typeof fm.name !== 'string' || !KEBAB.test(fm.name)) { problems.push(`${name}: name must be kebab-case, got ${JSON.stringify(fm.name)}`); continue }
  if (fm.name !== name) { problems.push(`${name}: name "${fm.name}" must match the directory name`); continue }
  if (typeof fm.description !== 'string' || fm.description.trim() === '') { problems.push(`${name}: description is required`); continue }
  if (fm.description.length > maxDescription) { problems.push(`${name}: description ${fm.description.length} chars exceeds the ${maxDescription}-char catalog cap`); continue }

  if (seen.has(fm.name)) problems.push(`${name}: duplicate skill name also provided by ${seen.get(fm.name)}`)
  seen.set(fm.name, file)
  ok++

  if (also && existsSync(join(also, name))) {
    problems.push(`${name}: also exists in ${also} — this root outranks it, so the other copy would be shadowed`)
  }
}

// Manifest drift: entry with a name that has no directory.
for (const entry of manifest.skills ?? []) {
  if (!existsSync(join(root, entry.name))) problems.push(`${entry.name}: listed in manifest.json but missing on disk`)
}

const total = (readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory())).length
const catalogChars = (manifest.skills ?? []).length
  ? (manifest.skills ?? []).reduce((sum, entry) => {
      const file = join(root, entry.name, 'SKILL.md')
      if (!existsSync(file)) return sum
      try {
        const fm = yaml.load(readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/)[1])
        return sum + Math.min((fm?.description ?? '').length, maxDescription)
      } catch { return sum }
    }, 0)
  : 0

console.log(`root: ${root}`)
console.log(`valid: ${ok} / ${total} skill directories`)
if (catalogChars > 0) console.log(`catalog payload: ${catalogChars} chars (~${Math.round(catalogChars / 2.2)} tokens per session)`)

if (problems.length > 0) {
  console.log(`\n${problems.length} problem(s):`)
  for (const problem of problems) console.log(`  - ${problem}`)
  process.exit(1)
}
console.log('no problems')
