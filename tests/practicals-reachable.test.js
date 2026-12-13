'use strict'
// A lesson whose graded practicals never reach the screen is dead content. The Python, Business, Power BI and Statistics screens have their
// own lesson pages (not the SQL screen's), so each must render the shared graded-practicals panel, and every lesson with graded practicals
// must belong to a module that has a screen showing them.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

test('every academy page that has its own lesson view shows the graded practicals of the lesson', () => {
  for (const f of ['PythonAcademy', 'BusinessAcademyFull', 'PowerBIAcademy', 'StatisticsAcademyFull']) {
    const src = read(`src/pages/${f}.tsx`)
    assert.ok(/import \{[^}]*GradedPracticals[^}]*\} from '\.\/SqlAcademy'/.test(src), `${f} imports the panel`)
    assert.ok(/<GradedPracticals key=\{[^}]+\} lessonId=\{[^}]+\} \/>/.test(src), `${f} renders it`)
  }
})

test('every module with graded practicals has a screen that shows them', () => {
  const shell = read('src/components/layout/AppShell.tsx')
  const viaSql = new Set([...shell.matchAll(/<SqlAcademy key="(\w+)"/g)].map((m) => m[1]))
  const ownPage = new Set(['python', 'business', 'powerbi', 'statistics'])
  for (const dir of fs.readdirSync(path.join(ROOT, 'content'))) {
    const f = path.join(ROOT, 'content', dir, 'curriculum.json')
    if (!fs.existsSync(f)) continue
    const graded = JSON.parse(fs.readFileSync(f, 'utf8')).lessons.some((l) => l.exercises.some((e) => e.exercise_type === 'sql_query' || e.exercise_type === 'python_code'))
    if (graded) assert.ok(viaSql.has(dir) || ownPage.has(dir), `${dir}: graded practicals but no screen shows them`)
  }
})
