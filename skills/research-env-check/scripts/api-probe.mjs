#!/usr/bin/env node
// Probe every scholarly API the research skills depend on, from *this* machine.
// A skill that documents 18 endpoints is worthless if half of them are unreachable
// or answer 200 with an empty body. Verdicts are computed from status + payload,
// never from the status code alone.
//
//   node api-probe.mjs            human table
//   node api-probe.mjs --json     machine readable
//   node api-probe.mjs --only openalex,crossref
import { spawnSync } from 'node:child_process'

const TIMEOUT_MS = 20_000
const UA = 'dsh-research-preset api-probe (+research env check)'
const contactEnv = process.env.OPENALEX_MAILTO || process.env.UNPAYWALL_EMAIL || process.env.CROSSREF_MAILTO
// Unpaywall and OpenAlex reject placeholder domains such as example.com with 422.
// Without a configured contact we must not fake a network failure: report CONFIG.
const contact = contactEnv || 'not-configured'
const contactConfigured = Boolean(contactEnv)

/** Count XML/JSON records without a parser dependency. */
const countXml = (tag) => (body) => (body.match(new RegExp(`<${tag}[\\s>]`, 'g')) ?? []).length
const jsonPath = (path) => (body) => {
  let value
  try { value = JSON.parse(body) } catch { return undefined }
  for (const key of path.split('.')) {
    if (value == null) return undefined
    value = value[key]
  }
  return value
}

const probes = [
  {
    name: 'openalex', doc: 'openalex.md', needs: [],
    url: `https://api.openalex.org/works?search=attention%20is%20all%20you%20need&per-page=2&mailto=${encodeURIComponent(contact)}`,
    count: jsonPath('meta.count'), expected: (v) => v > 1_000_000,
  },
  {
    name: 'crossref', doc: 'crossref.md', needs: [],
    url: 'https://api.crossref.org/works?query.bibliographic=attention+is+all+you+need&rows=2',
    count: jsonPath('message.total-results'), expected: (v) => v > 1_000_000,
  },
  {
    name: 'semantic-scholar', doc: 'semantic-scholar.md', needs: ['SEMANTIC_SCHOLAR_API_KEY(强烈建议)'],
    url: 'https://api.semanticscholar.org/graph/v1/paper/search?query=attention&fields=title,year&limit=2',
    count: jsonPath('total'), expected: (v) => v > 1000,
  },
  {
    name: 's2-by-doi', doc: 'semantic-scholar.md', needs: [],
    url: 'https://api.semanticscholar.org/graph/v1/paper/DOI:10.1038/nature12373?fields=title,year',
    count: jsonPath('title'), expected: (v) => typeof v === 'string' && v.length > 0,
  },
  {
    name: 'arxiv', doc: 'arxiv.md', needs: [],
    url: 'http://export.arxiv.org/api/query?search_query=all:attention&max_results=2',
    count: countXml('entry'), expected: (v) => v >= 1,
  },
  {
    name: 'pubmed', doc: 'pubmed.md', needs: [],
    url: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=attention+transformer&retmode=json&retmax=2',
    count: jsonPath('esearchresult.count'), expected: (v) => Number(v) > 1000,
  },
  {
    name: 'pmc', doc: 'pmc.md', needs: [],
    url: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pmc&id=7029759&retmode=xml',
    count: countXml('article'), expected: (v) => v >= 1,
  },
  {
    name: 'europepmc', doc: 'europepmc.md', needs: [],
    url: 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=attention&format=json&pageSize=2',
    count: jsonPath('hitCount'), expected: (v) => v > 1000,
  },
  {
    name: 'biorxiv', doc: 'biorxiv.md', needs: [],
    url: 'https://api.biorxiv.org/details/biorxiv/2026-01-02/2026-01-03',
    count: jsonPath('messages.0.status'), expected: (v) => v === 'ok',
  },
  {
    name: 'medrxiv', doc: 'medrxiv.md', needs: [],
    url: 'https://api.medrxiv.org/details/medrxiv/2026-01-02/2026-01-03',
    count: jsonPath('messages.0.status'), expected: (v) => v === 'ok',
  },
  {
    name: 'doaj', doc: 'doaj.md', needs: [],
    url: 'https://doaj.org/api/search/articles/attention?pageSize=2',
    count: jsonPath('total'), expected: (v) => v > 1000,
  },
  {
    name: 'unpaywall', doc: 'unpaywall.md', needs: ['UNPAYWALL_EMAIL'],
    url: `https://api.unpaywall.org/v2/10.1038/nature12373?email=${encodeURIComponent(contact)}`,
    count: jsonPath('doi'), expected: (v) => typeof v === 'string' && v.length > 0,
  },
  {
    name: 'opencitations', doc: 'opencitations.md', needs: [],
    url: 'https://opencitations.net/index/api/v1/citations/10.1038/nature12373',
    count: (body) => { try { return JSON.parse(body).length } catch { return undefined } }, expected: (v) => v >= 1,
  },
  {
    name: 'ror', doc: 'ror.md', needs: [],
    url: 'https://api.ror.org/organizations?query=harvard',
    count: jsonPath('number_of_results'), expected: (v) => v >= 1,
  },
  {
    name: 'zenodo', doc: 'zenodo.md', needs: [],
    url: 'https://zenodo.org/api/records?q=attention&size=1',
    count: (body) => { try { return JSON.parse(body).hits.total } catch { return undefined } }, expected: (v) => v >= 1,
  },
  {
    name: 'figshare', doc: 'figshare.md', needs: [],
    url: 'https://api.figshare.com/v2/articles?page_size=1',
    count: (body) => { try { const d = JSON.parse(body); return Array.isArray(d) ? d.length : undefined } catch { return undefined } }, expected: (v) => v >= 1,
  },
  {
    name: 'pubtator', doc: 'pubtator.md', needs: [],
    url: 'https://www.ncbi.nlm.nih.gov/research/pubtator3-api/entity/autocomplete/?query=BRCA1',
    count: (body) => { try { const d = JSON.parse(body); return Array.isArray(d) ? d.length : undefined } catch { return undefined } }, expected: (v) => v >= 1,
  },
  {
    name: 'biostudies', doc: 'biostudies.md', needs: [],
    url: 'https://www.ebi.ac.uk/biostudies/api/v1/search?query=attention&pageSize=1',
    count: jsonPath('totalHits'), expected: (v) => v >= 1,
  },
  {
    name: 'core', doc: 'core.md', needs: ['CORE_API_KEY(必需)'],
    url: 'https://api.core.ac.uk/v3/search/works?q=attention&limit=1',
    count: (body) => { try { return JSON.parse(body).totalHits } catch { return undefined } }, expected: (v) => v >= 1,
  },
  {
    name: 'doi.org', doc: '(引文核查依赖)', needs: [],
    url: 'https://doi.org/10.1038/nature12373',
    method: 'HEAD', redirect: 'manual',
    count: (body) => body.length, expected: () => true, custom: 'status',
  },
  {
    name: 'zotero-local', doc: 'zotero.md', needs: ['本机 Zotero 运行'],
    url: 'http://127.0.0.1:23119/api/users/0/items?limit=1',
    count: (body) => body.length, expected: () => true, custom: 'status',
  },
]

function arg(flag) {
  const i = process.argv.indexOf(flag)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const only = arg('--only')?.split(',').map((s) => s.trim()).filter(Boolean)
const json = process.argv.includes('--json')
const targets = only ? probes.filter((p) => only.includes(p.name)) : probes

async function probeOne(probe) {
  const started = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(probe.url, {
      method: probe.method ?? 'GET',
      redirect: probe.redirect ?? 'follow',
      signal: controller.signal,
      headers: { 'user-agent': UA, accept: 'application/json, application/xml, text/xml, */*' },
    })
    const body = probe.method === 'HEAD' ? '' : await res.text()
    const elapsed = Date.now() - started
    const records = probe.count ? probe.count(body) : undefined

    let verdict
    // 403 from a CDN/WAF page is a different failure from 403 "your key is wrong".
    if (res.status === 403) verdict = 'BLOCKED'
    else if (res.status === 401) verdict = 'AUTH'
    else if (res.status === 429) verdict = probe.name === 'core' ? 'KEY' : 'RATE'
    else if (res.status === 422) verdict = contactConfigured ? 'HTTP' : 'CONFIG'
    else if (probe.custom === 'status') verdict = res.status < 400 ? 'OK' : 'HTTP'
    else if (res.status >= 400) verdict = 'HTTP'
    else if (records === undefined) verdict = 'PARSE'
    else if (probe.expected && !probe.expected(records)) verdict = records === 0 ? 'EMPTY' : 'ODD'
    else verdict = 'OK'

    return { name: probe.name, verdict, status: res.status, ms: elapsed, records, needs: probe.needs }
  } catch (error) {
    const elapsed = Date.now() - started
    const aborted = controller.signal.aborted
    return { name: probe.name, verdict: aborted ? 'TIMEOUT' : 'NET', status: null, ms: elapsed, records: undefined, needs: probe.needs, error: String(error?.message ?? error).slice(0, 120) }
  } finally {
    clearTimeout(timer)
  }
}

// Semantic Scholar is the one endpoint that punishes bursts: three quick calls.
async function burstCheck() {
  const results = []
  for (let i = 0; i < 3; i++) {
    const r = await probeOne({ name: `semantic-scholar burst ${i + 1}`, url: probes[2].url, count: probes[2].count, expected: probes[2].expected, needs: [] })
    results.push(r)
  }
  return results
}

/**
 * Node's fetch and the OS network stack disagree more often than people expect:
 * on this machine `api.crossref.org` resolves to a CGNAT address, undici gives up
 * with "fetch failed" while the system curl answers 200 in 2.6 s. A NET verdict
 * must therefore be re-checked with curl before it is reported as an outage.
 */
function curlFallback(probe) {
  if (!probe.count) return undefined
  const args = ['-s', '--max-time', '30', '-o', '-', '-w', '\\n__CODE__%{http_code}', '-A', UA, probe.url]
  const result = spawnSync('curl', args, { encoding: 'utf8', windowsHide: true, timeout: 35_000 })
  if (result.error || result.status !== 0) return undefined
  const marker = result.stdout.lastIndexOf('__CODE__')
  if (marker < 0) return undefined
  const body = result.stdout.slice(0, marker)
  const code = Number(result.stdout.slice(marker + '__CODE__'.length).trim())
  const records = probe.count(body)
  const ok = code < 400 && (records === undefined ? false : (probe.expected ? probe.expected(records) : true))
  return ok ? { status: code, records } : undefined
}

const results = []
const queue = [...targets]
const workers = Array.from({ length: 4 }, async () => {
  while (queue.length > 0) {
    const next = queue.shift()
    let outcome = await probeOne(next)
    // On a flaky network one NET/TIMEOUT proves nothing: retry once and say so.
    if (outcome.verdict === 'NET' || outcome.verdict === 'TIMEOUT') {
      const retry = await probeOne(next)
      if (retry.verdict !== 'NET' && retry.verdict !== 'TIMEOUT') {
        outcome = { ...retry, verdict: 'FLAKY', note: `首次 ${outcome.verdict},重试成功` }
      } else {
        const viaCurl = curlFallback(next)
        outcome = viaCurl
          ? { ...outcome, verdict: 'FLAKY', status: viaCurl.status, records: viaCurl.records, note: 'fetch 失败,系统 curl 成功' }
          : { ...retry, note: 'fetch 与重试都失败' }
      }
    }
    results.push(outcome)
  }
})
await Promise.all(workers)

const burst = targets.some((p) => p.name === 'semantic-scholar') ? await burstCheck() : []

// Keep the documented order, then append the burst probes.
results.sort((a, b) => {
  const ia = probes.findIndex((p) => p.name === a.name)
  const ib = probes.findIndex((p) => p.name === b.name)
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
})

const summary = results.reduce((acc, r) => ({ ...acc, [r.verdict]: (acc[r.verdict] ?? 0) + 1 }), {})

if (json) {
  console.log(JSON.stringify({ generatedAt: new Date().toISOString(), contact, summary, results, burst }, null, 2))
  process.exit(0)
}

console.log(`scholarly API probe  ${new Date().toISOString()}  contact=${contact}`)
console.log(`verdicts: ${Object.entries(summary).map(([k, v]) => `${v} ${k}`).join(' / ')}\n`)
const pad = (s, n) => String(s ?? '').padEnd(n)
console.log(`  ${pad('api', 20)} ${pad('verdict', 8)} ${pad('http', 5)} ${pad('ms', 6)} ${pad('records', 12)} needs`)
for (const r of results) {
  console.log(`  ${pad(r.name, 20)} ${pad(r.verdict, 8)} ${pad(r.status ?? '-', 5)} ${pad(r.ms, 6)} ${pad(r.records ?? '-', 12)} ${(r.needs ?? []).join(', ')}${r.error ? '  ' + r.error : ''}`)
}
if (burst.length > 0) {
  console.log(`\nsemantic-scholar 连发 3 次: ${burst.map((r) => `${r.verdict}(${r.status ?? 'x'})`).join(' → ')}`)
}
const bad = results.filter((r) => !['OK'].includes(r.verdict))
if (bad.length > 0) {
  console.log('\n不可用/受限的端点:')
  for (const r of bad) console.log(`  - ${r.name}: ${r.verdict}${r.status ? ` HTTP ${r.status}` : ''}${r.error ? ` — ${r.error}` : ''}`)
}

// Report which python helpers the skill expects, so a missing runtime surfaces here too.
const py = spawnSync('python', ['--version'], { encoding: 'utf8' })
console.log(`\npython(paper-lookup 的 scripts/ 依赖 python 3): ${(py.stdout || py.stderr || 'missing').trim()}`)
