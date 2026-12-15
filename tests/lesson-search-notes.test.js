'use strict'
// Lesson search and personal lesson notes: real handlers, real database, the shipped 203 lessons.
const test = require('node:test')
const assert = require('node:assert/strict')
const { bootWithIpc } = require('./helpers/ipc')
const { makeLearner, src } = require('./helpers/harness')

const app = bootWithIpc({ prefix: 'dbi-search-notes' })
let db
test.before(async () => {
  db = await app.start()
  makeLearner(app, db, 'ann')
  makeLearner(app, db, 'ben')
})

const total = () => db.getDb().prepare('SELECT COUNT(*) c FROM lessons').get().c

// ── search ──
test('search finds lessons by words in the title, with title matches first', async () => {
  const hits = await app.invoke('lessons:search', { userId: 'ann', query: 'docker' })
  assert.ok(hits.length > 0, 'the Docker lessons are found')
  assert.match(hits[0].title.toLowerCase(), /docker/, 'a title match ranks first')
  for (const h of hits) assert.deepEqual(Object.keys(h).sort(), ['description', 'id', 'level', 'module', 'score', 'snippet', 'title', 'user_status'])
})

test('every word must be present, matching is case-insensitive, and nonsense finds nothing', async () => {
  const one = await app.invoke('lessons:search', { userId: 'ann', query: 'SQL' })
  const both = await app.invoke('lessons:search', { userId: 'ann', query: 'sql zzqxjwv' })
  assert.ok(one.length > 0)
  assert.equal(both.length, 0)
  assert.deepEqual(await app.invoke('lessons:search', { userId: 'ann', query: 'zzqxjwv' }), [])
})

test('empty, too-short, non-text and hostile queries are safe', async () => {
  for (const q of ['', ' ', 'a', null, undefined, 5, {}, [], "'; DROP TABLE lessons; --", '%', '_', '\\', '😀', 'x'.repeat(10000)]) {
    const r = await app.invoke('lessons:search', { userId: 'ann', query: q })
    assert.ok(Array.isArray(r), `a list for ${String(q).slice(0, 12)}`)
    assert.ok(r.length <= 40)
  }
  assert.equal(total() > 0, true, 'the lessons table is untouched')
})

test('a result carries this learner\'s own status and a readable snippet around the match', async () => {
  const first = (await app.invoke('lessons:search', { userId: 'ann', query: 'primary key' }))[0]
  assert.ok(first)
  assert.ok(first.snippet.length > 0 && first.snippet.length <= 150)
  assert.ok(!/[#*`|]/.test(first.snippet), 'no markdown symbols in the snippet')
  db.getDb().prepare("INSERT INTO lesson_progress (id, user_id, lesson_id, status) VALUES ('sp1','ben',?, 'complete') ON CONFLICT(user_id, lesson_id) DO UPDATE SET status='complete'").run(first.id)
  const ben = (await app.invoke('lessons:search', { userId: 'ben', query: 'primary key' })).find((h) => h.id === first.id)
  assert.equal(ben.user_status, 'complete')
  const ann = (await app.invoke('lessons:search', { userId: 'ann', query: 'primary key' })).find((h) => h.id === first.id)
  assert.notEqual(ann.user_status, 'complete', 'ann has not finished it')
})

test('searching changes nothing in the database', async () => {
  const snap = () => ['lessons', 'lesson_progress', 'lesson_notes'].map((t) => db.getDb().prepare(`SELECT COUNT(*) c FROM ${t}`).get().c)
  const before = snap()
  await app.invoke('lessons:search', { userId: 'ann', query: 'join' })
  assert.deepEqual(snap(), before)
})

// ── notes ──
const LESSON = () => db.getDb().prepare('SELECT id FROM lessons ORDER BY id LIMIT 1').get().id

test('a note is saved, read back, replaced and cleared; an empty note removes the row', async () => {
  const id = LESSON()
  assert.deepEqual(await app.invoke('notes:get', { userId: 'ann', lessonId: id }), { body: '', updated_at: null })
  assert.deepEqual(await app.invoke('notes:save', { userId: 'ann', lessonId: id, body: 'Use a LEFT JOIN for Imara stock.' }), { success: true })
  assert.equal((await app.invoke('notes:get', { userId: 'ann', lessonId: id })).body, 'Use a LEFT JOIN for Imara stock.')
  await app.invoke('notes:save', { userId: 'ann', lessonId: id, body: 'Second version' })
  assert.equal((await app.invoke('notes:get', { userId: 'ann', lessonId: id })).body, 'Second version')
  assert.equal(db.getDb().prepare("SELECT COUNT(*) c FROM lesson_notes WHERE user_id='ann'").get().c, 1, 'one row per lesson')
  await app.invoke('notes:save', { userId: 'ann', lessonId: id, body: '   \n ' })
  assert.deepEqual(await app.invoke('notes:get', { userId: 'ann', lessonId: id }), { body: '', updated_at: null })
})

test('notes are private to the learner and stored as plain text, never run as SQL', async () => {
  const id = LESSON()
  const evil = "x'); DROP TABLE lessons; -- <script>alert(1)</script>"
  await app.invoke('notes:save', { userId: 'ann', lessonId: id, body: evil })
  assert.equal((await app.invoke('notes:get', { userId: 'ann', lessonId: id })).body, evil)
  assert.equal((await app.invoke('notes:get', { userId: 'ben', lessonId: id })).body, '', 'ben sees none of ann\'s notes')
  assert.ok(total() > 0)
})

test('bad notes are refused with a reason and nothing is saved', async () => {
  const id = LESSON()
  const before = db.getDb().prepare('SELECT COUNT(*) c FROM lesson_notes').get().c
  for (const bad of [{ lessonId: 'no-such-lesson', body: 'x' }, { lessonId: id, body: 5 }, { lessonId: id, body: null }, { lessonId: id, body: 'x'.repeat(20001) }, { lessonId: {}, body: 'x' }]) {
    const r = await app.invoke('notes:save', { userId: 'ben', ...bad })
    assert.equal(r.success, false)
    assert.ok(r.error)
  }
  assert.equal(db.getDb().prepare('SELECT COUNT(*) c FROM lesson_notes').get().c, before)
  assert.deepEqual(await app.invoke('notes:save', { userId: 'ben', lessonId: id, body: 'x'.repeat(20000) }), { success: true }, 'the limit itself is allowed')
})

test('notes travel in a progress backup and restoring twice never duplicates or overwrites', async () => {
  const B = app.req('services/backup.service')
  const id = LESSON()
  await app.invoke('notes:save', { userId: 'ann', lessonId: id, body: 'kept in the backup' })
  const file = B.exportProgress('ann')
  assert.ok(file.tables.lesson_notes.some((n) => n.body === 'kept in the backup'))
  makeLearner(app, db, 'cy')
  assert.equal(B.importProgress('cy', file).success, true)
  assert.equal((await app.invoke('notes:get', { userId: 'cy', lessonId: id })).body, 'kept in the backup')
  await app.invoke('notes:save', { userId: 'cy', lessonId: id, body: 'cy edited it later' })
  B.importProgress('cy', file)
  assert.equal((await app.invoke('notes:get', { userId: 'cy', lessonId: id })).body, 'cy edited it later', 'a restore never overwrites newer local text')
  assert.equal(db.getDb().prepare("SELECT COUNT(*) c FROM lesson_notes WHERE user_id='cy'").get().c, 1)
})

test('deleting a learner removes their notes', async () => {
  makeLearner(app, db, 'dee')
  await app.invoke('notes:save', { userId: 'dee', lessonId: LESSON(), body: 'bye' })
  db.getDb().prepare("DELETE FROM users WHERE id='dee'").run()
  assert.equal(db.getDb().prepare("SELECT COUNT(*) c FROM lesson_notes WHERE user_id='dee'").get().c, 0)
})

test('a lapsed licence still lets the learner search and read notes, but not write them', async () => {
  const G = app.req('licensing/licence-gate')
  const lapsed = { ok: false, read_only: true }
  assert.equal(G.allows('lessons:search', lapsed), true)
  assert.equal(G.allows('notes:get', lapsed), true)
  assert.equal(G.allows('notes:save', lapsed), false)
})

// ── the screens ──
test('every academy lesson view shows the notes panel, and Search is in the menu and the page map', () => {
  for (const f of ['SqlAcademy', 'ExcelAcademy', 'PythonAcademy', 'PowerBIAcademy', 'StatisticsAcademyFull', 'BusinessAcademyFull']) {
    const s = src(`src/pages/${f}.tsx`)
    assert.match(s, /import LessonNotes from/, f)
    assert.match(s, /<LessonNotes lessonId=/, f)
  }
  assert.match(src('src/components/layout/Sidebar.tsx'), /id: 'search'/)
  assert.match(src('src/components/layout/AppShell.tsx'), /search:\s+<LessonSearch \/>/)
  const search = src('src/pages/LessonSearch.tsx')
  assert.match(search, /setPendingLesson\(h\.id\)/)
  assert.match(search, /window\.api\.lessons\.search/)
  const notes = src('src/components/ui/LessonNotes.tsx')
  assert.match(notes, /window\.api\.notes\.save/)
  assert.match(notes, /window\.api\.notes\.get/)
})
