'use strict'
// The practice companies (trading business, clinic, SACCO). Each has its own tables, identical on every machine, kept apart from the others,
// and carries exactly the faults its lessons teach. Every model answer is accepted by the real grader; a company is found from the exercise id.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { bootWithIpc } = require('./helpers/ipc')
const { makeUser, makeLearner, src } = require('./helpers/harness')

const h = bootWithIpc({ prefix: 'dbi-universe' })
let db, sql, lessons
test.before(async () => {
  db = await h.start(); makeUser(db, 'u'); sql = h.req('services/sql.service')
  lessons = JSON.parse(fs.readFileSync(path.join(h.ROOT, 'content/bizsolver/curriculum.json'), 'utf8')).lessons
})
const run = async (id, query) => { const r = await sql.executeSQL({ sandboxId: `ex_${id}_u`, userId: 'u', query }); assert.equal(r.success, true, r.error); return r.rows }
const one = async (id, query) => (await run(id, query))[0]

test('the registry finds the company from the exercise id, and the longest prefix wins', () => {
  const U = h.req('services/universe')
  assert.deepEqual(U.COMPANIES.map((c) => c.id), ['shop', 'clinic', 'sacco'])
  assert.equal(U.companyForSandbox('ex_bp-3-e1_u').id, 'shop')
  assert.equal(U.companyForSandbox('ex_fd-1-e1_u').id, 'shop')
  assert.equal(U.companyForSandbox('ex_bp-clinic-4_u').id, 'clinic')
  assert.equal(U.companyForSandbox('ex_bp-sacco-4_u').id, 'sacco')
  assert.equal(U.companyForSandbox('ex_sql-g1-e1_u'), null)
  const tables = U.COMPANIES.flatMap((c) => c.datasets.map((d) => d.table))
  assert.equal(new Set(tables).size, tables.length, 'no two companies share a table name')
  for (const c of U.COMPANIES) for (const d of c.datasets) assert.ok(d.table.startsWith(c.id === 'shop' ? 'shop_' : c.id + '_'), `${d.table} is named for its company`)
})

test('each company is listed under its own domain, and the tables chip in the exercise screen matches', () => {
  const rows = (domain) => db.getDb().prepare('SELECT table_name, row_count FROM bundled_datasets WHERE domain = ? ORDER BY table_name').all(domain)
  const page = src('src/pages/SqlAcademy.tsx')
  const chip = (name) => page.match(new RegExp(`${name}_TABLES = '([^']+)'`))[1].split(', ').sort()
  assert.deepEqual(rows('clinic').map((r) => r.table_name), chip('CLINIC'))
  assert.deepEqual(rows('sacco').map((r) => r.table_name), chip('SACCO'))
  assert.equal(rows('bizsolver').length, 13)
  assert.deepEqual(rows('clinic').map((r) => r.table_name), ['clinic_claims', 'clinic_dispensing', 'clinic_patients', 'clinic_visits'])
})

test('the company tables are separate: an exercise sees its own company and no other', async () => {
  const bad = async (id, q) => assert.equal((await sql.executeSQL({ sandboxId: `ex_${id}_u`, userId: 'u', query: q })).success, false)
  await bad('bp-clinic-1', 'SELECT COUNT(*) FROM shop_sales')
  await bad('bp-clinic-1', 'SELECT COUNT(*) FROM sacco_loans')
  await bad('bp-sacco-1', 'SELECT COUNT(*) FROM clinic_visits')
  await bad('bp-3-e1', 'SELECT COUNT(*) FROM clinic_visits')
  await bad('de-1-e1', 'SELECT COUNT(*) FROM sacco_members')
})

test('the clinic and the SACCO are identical on every machine and carry exactly the planted faults', async () => {
  const U = h.req('services/universe')
  const counts = { clinic_patients: 324, clinic_visits: 2222, clinic_dispensing: 1400, clinic_claims: 760, sacco_members: 232, sacco_contributions: 2408, sacco_loans: 150, sacco_repayments: 520, sacco_guarantors: 300 }
  for (const [t, n] of Object.entries(counts)) {
    const id = t.startsWith('clinic') ? 'bp-clinic-p' : 'bp-sacco-p'
    assert.equal((await one(id, `SELECT COUNT(*) AS n FROM ${t}`)).n, n, t)
    assert.equal(U.COMPANIES.flatMap((c) => c.datasets).find((d) => d.table === t).rows, n, `${t}: the declared row count is the real one`)
  }
  const C = 'bp-clinic-p', S = 'bp-sacco-p'
  const first = await one(C, `SELECT COUNT(*) AS v, SUM(visit_date > '2025-12-31') AS future FROM clinic_visits`)
  assert.deepEqual([first.v, first.future], [2222, 5])
  assert.equal((await one(C, `SELECT COUNT(*) AS n FROM clinic_dispensing WHERE qty <= 0`)).n, 7, 'returned or empty dispensing lines')
  assert.equal((await one(S, `SELECT COUNT(*) AS n FROM sacco_contributions WHERE amount < 0`)).n, 6)
  assert.equal((await one(S, `SELECT COUNT(*) AS n FROM sacco_loans WHERE status = 'written_off' AND written_off_on IS NOT NULL`)).n, 4)
  assert.equal((await one(S, `SELECT COUNT(*) AS n FROM sacco_loans WHERE status <> 'written_off' AND written_off_on IS NOT NULL`)).n, 0, 'only written-off loans have a write-off date')
  // the invented people carry no real-looking phone or ID numbers
  assert.equal((await one(C, `SELECT COUNT(*) AS n FROM clinic_patients WHERE CAST(phone AS TEXT) NOT LIKE '%700%'`)).n, 0)
  assert.equal((await one(S, `SELECT COUNT(*) AS n FROM sacco_members WHERE REPLACE(REPLACE(CAST(id_number AS TEXT), ' ', ''), '.', '') NOT LIKE '9000%'`)).n, 0)
})

test('every clinic and SACCO exercise: the model answer scores through the real channel, a wrong answer is explained', async () => {
  makeLearner(h, db, 's')
  const mine = lessons.filter((l) => l.id === 'bp-clinic' || l.id === 'bp-sacco')
  assert.equal(mine.length, 2)
  for (const l of mine) {
    assert.equal(l.exercises.length, 7)
    assert.equal(l.quiz.length, 5)
    for (const e of l.exercises) {
      assert.ok(e.id.startsWith(l.id + '-'), `${e.id} is named for its lesson so the right company loads`)
      const ok = await h.invoke('exercises:submit', { userId: 's', exerciseId: e.id, answer: e.solution })
      assert.equal(ok.validation.correct, true, `${e.id}: ${ok.validation.feedback}`)
      const bad = await h.invoke('exercises:submit', { userId: 's', exerciseId: e.id, answer: l.id === 'bp-clinic' ? 'SELECT COUNT(*) AS visits FROM clinic_visits' : 'SELECT COUNT(*) AS members FROM sacco_members' })
      assert.equal(bad.validation.correct, false, `${e.id} must reject a wrong answer`)
    }
  }
})

test('both lessons say the data is invented, teach the audit method, and the SACCO rule is labelled as the practice SACCO\'s own', () => {
  const clinic = lessons.find((l) => l.id === 'bp-clinic').theory_md, sacco = lessons.find((l) => l.id === 'bp-sacco').theory_md
  assert.match(clinic, /invented/i); assert.match(sacco, /invented/i)
  assert.match(sacco, /(own|invented)[^.]*(rule|limit)|(rule|limit)[^.]*(own|invented)/i)
  assert.match(clinic, /does not prove|cannot prove|not proof|not prove/i); assert.match(sacco, /does not prove|cannot prove|not proof|not prove/i)
})
