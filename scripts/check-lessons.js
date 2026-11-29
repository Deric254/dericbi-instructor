'use strict'
// Checks integrated lessons (those with a "## Hook") in the named academies against the blueprint, and the evidence files they use.
// Usage: node scripts/check-lessons.js sql excel      (after `npm run build:electron`)   Exits 1 and says why when anything is wrong.
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.join(__dirname, '..')
const { requireTs } = require(path.join(ROOT, 'tests/helpers/ts'))
const D = requireTs('src/lib/diagram.ts')
const E = require(path.join(ROOT, 'dist-electron/services/evidence.js'))
const bp = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/path/blueprint.json'), 'utf8'))
const concepts = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'content/concepts/concepts.json'), 'utf8')).concepts.map((c) => c.id))
const dir = path.join(ROOT, 'content/evidence')
const files = fs.readdirSync(dir).filter((f) => /^library(-[a-z0-9]+)?\.json$/.test(f))
const entries = []; const problems = []
for (const f of files) { try { for (const e of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).entries) { if (!E.validEntry(e)) problems.push(`${f}: invalid entry ${e && e.id}`); else if (!e.concepts.every((c) => concepts.has(c))) problems.push(`${f}: ${e.id} has an unknown concept`); else if (Date.parse(e.checked) > Date.now()) problems.push(`${f}: ${e.id} checked in the future`); entries.push(e) } } catch (x) { problems.push(`${f}: ${x.message}`) } }
const ids = entries.map((e) => e.id); const dup = ids.filter((x, i) => ids.indexOf(x) !== i); if (dup.length) problems.push('duplicate evidence ids: ' + [...new Set(dup)].join(', '))
const byId = Object.fromEntries(entries.map((e) => [e.id, e]))
const sections = (md) => { const out = {}; let cur = null; for (const line of md.split('\n')) { const m = /^## (.+)$/.exec(line); if (m) { cur = m[1].trim(); out[cur] = '' } else if (cur) out[cur] += line + '\n' } return out }
const blocks = (md, lang) => [...md.matchAll(new RegExp('```' + lang + '\\n([\\s\\S]*?)\\n```', 'g'))].map((m) => m[1].trim())
let n = 0, total = 0
for (const mod of process.argv.slice(2)) {
  const f = path.join(ROOT, 'content', mod, 'curriculum.json'); if (!fs.existsSync(f)) { problems.push(`no academy ${mod}`); continue }
  for (const l of JSON.parse(fs.readFileSync(f, 'utf8')).lessons) {
    total++; if (!l.theory_md.includes('## Hook')) { problems.push(`${l.id}: not yet in the new format`); continue }
    n++; const sec = sections(l.theory_md); const w = (m) => problems.push(`${l.id}: ${m}`)
    if (JSON.stringify(Object.keys(sec)) !== JSON.stringify(bp.steps.map((s) => s.heading))) { w('headings must be exactly ' + bp.steps.map((s) => s.heading).join(' | ') + ' but are ' + Object.keys(sec).join(' | ')); continue }
    for (const [k, b] of Object.entries(sec)) if (b.trim().length <= 40) w(`"${k}" is too short`)
    if (!/\?$/.test(sec['Predict'].trim())) w('Predict must end with a question mark')
    const dg = blocks(sec['Diagram'], 'diagram'); if (!dg.length) w('Diagram needs a ```diagram block'); dg.forEach((d) => { if (!D.parseDiagram(d)) w('diagram does not parse (max 12 nodes, labels up to 40 characters, side business|tech|bridge, edges are [from,to] pairs of node ids)') })
    const cs = blocks(sec['Case'], 'evidence'); if (!cs.length) w('Case needs an ```evidence block with a library id'); cs.forEach((i) => { if (!['case', 'history'].includes(byId[i] && byId[i].kind)) w(`Case id ${i} is not a case/history entry in the library`) })
    if (!/Technology side:/.test(sec['Bridge']) || !/Business side:/.test(sec['Bridge'])) w('Bridge needs "Technology side:" and "Business side:"')
    const q = blocks(l.theory_md, 'evidence').filter((i) => byId[i] && byId[i].kind === 'quote'); if (q.length > 1) w('more than one quote'); q.forEach((i) => { if (!blocks(sec['Hook'], 'evidence').includes(i)) w('a quote belongs in the Hook') })
  }
}
console.log(`${n}/${total} lessons in the new format; ${entries.length} evidence entries`)
if (problems.length) { console.log('PROBLEMS:\n' + problems.join('\n')); process.exit(1) }
