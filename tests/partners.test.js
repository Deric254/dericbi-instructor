'use strict'
// Partner courses (Tujengane Digital Skills) are optional links. They must never break the app, never leave the partner's own site,
// and every module they name must exist.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { requireTs } = require('./helpers/ts')
const ROOT = path.join(__dirname, '..')
const { readCatalogue, readAll } = requireTs('src/lib/partners-core.ts')
const file = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/partners/tujengane.json'), 'utf8'))

test('the shipped Tujengane file is valid and every course keeps its fields', () => {
  const cat = readCatalogue(file)
  assert.ok(cat)
  assert.equal(cat.courses.length, file.courses.length, 'no course was dropped as invalid')
  const modules = new Set(fs.readdirSync(path.join(ROOT, 'content')).filter((d) => fs.existsSync(path.join(ROOT, 'content', d, 'curriculum.json'))))
  for (const c of cat.courses) {
    assert.ok(c.url.startsWith('https://dericbiskills.vercel.app/'), c.id)
    for (const f of c.fits) assert.ok(modules.has(f), `${c.id}: unknown academy ${f}`)
  }
})

test('broken, missing or hostile files show nothing and throw nothing', () => {
  assert.equal(readCatalogue(null), null)
  assert.equal(readCatalogue({}), null)
  assert.equal(readCatalogue({ ...file, courses: 'x' }), null)
  assert.deepEqual(readAll({}), [])
  const evil = { ...file, courses: [{ ...file.courses[0], url: 'https://evil.example.com/x' }, { ...file.courses[1], url: 'javascript:alert(1)' }, { ...file.courses[2], url: 'http://dericbiskills.vercel.app/a' }] }
  assert.equal(readCatalogue(evil), null, 'links to other sites, javascript: and plain http are all dropped')
  const one = readCatalogue({ ...file, courses: [file.courses[0], file.courses[0], { ...file.courses[1], when: 'whenever' }] })
  assert.equal(one.courses.length, 1, 'duplicates and bad fields are dropped, the good course stays')
})

test('the screens that show partner courses import the component, which renders nothing without data', () => {
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
  assert.ok(/<PartnerCourses academyTitles=/.test(read('src/pages/Dashboard.tsx')))
  assert.ok(/<PartnerCoursesChip moduleId=\{course\} \/>/.test(read('src/pages/SqlAcademy.tsx')))
  assert.ok(/<PartnerCoursesChip moduleId="excel" \/>/.test(read('src/pages/ExcelAcademy.tsx')))
  const comp = read('src/components/ui/PartnerCourses.tsx')
  assert.ok(/length === 0\) return null/.test(comp))
  assert.ok(!/fetch\(|XMLHttpRequest|localStorage|licen[cs]e|password|secret/i.test(comp + read('src/lib/partners.ts')), 'no network, storage, licence or password handling')
})
