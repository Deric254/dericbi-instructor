'use strict'
// The "you finished a course" celebration: it fires the first time every lesson of a course is complete, once per learner and
// course for ever. Repeating a lesson, finishing part of a course, or another learner's progress never triggers it.
const test = require('node:test')
const assert = require('node:assert/strict')
const { bootWithIpc } = require('./helpers/ipc')
const { src } = require('./helpers/harness')

const app = bootWithIpc({ prefix: 'dbi-celebrate' })
let db, Auth, C
const g = () => db.getDb()
const MODULE = 'foundations'

test.before(async () => {
  db = await app.start()
  Auth = app.req('services/auth.service'); C = app.req('services/celebration')
})
const learner = async (email) => (await Auth.register({ name: 'L', email, password: 'Secret#123', experience_level: 'beginner', learning_goals: [] })).user.id
const lessons = (m = MODULE) => g().prepare('SELECT id FROM lessons WHERE module = ? ORDER BY id').all(m).map((r) => r.id)
const complete = (uid, lid) => g().prepare(`INSERT INTO lesson_progress (id, user_id, lesson_id, status, completed_at) VALUES (?, ?, ?, 'complete', datetime('now'))
  ON CONFLICT(user_id, lesson_id) DO UPDATE SET status='complete'`).run(`t_${uid}_${lid}`, uid, lid)

test('nothing is announced until the very last lesson of the course is done', async () => {
  const uid = await learner('a@example.com'); const ids = lessons()
  assert.ok(ids.length >= 3)
  for (const id of ids.slice(0, -1)) { complete(uid, id); assert.equal(C.courseCompleted(uid, id, false), null, 'a course with lessons left does not celebrate') }
  const last = ids[ids.length - 1]; complete(uid, last)
  assert.deepEqual(C.courseCompleted(uid, last, false), { module: MODULE, lessons: ids.length })
})

test('it happens once: repeating any lesson, or asking again, never celebrates a second time', async () => {
  const uid = await learner('b@example.com'); const ids = lessons()
  for (const id of ids) complete(uid, id)
  const last = ids[ids.length - 1]
  assert.ok(C.courseCompleted(uid, last, false))
  assert.equal(C.courseCompleted(uid, last, false), null, 'the mark is already taken')
  assert.equal(C.courseCompleted(uid, ids[0], false), null)
  assert.equal(C.courseCompleted(uid, last, true), null, 'a lesson that was already complete is a repeat')
})

test('a repeat never celebrates, even when the mark is missing (a restored account)', async () => {
  const uid = await learner('c@example.com'); const ids = lessons()
  for (const id of ids) complete(uid, id)
  assert.equal(C.courseCompleted(uid, ids[ids.length - 1], true), null)
})

test('it belongs to one learner: someone else finishing the course still gets their own', async () => {
  const x = await learner('d@example.com'); const y = await learner('e@example.com'); const ids = lessons()
  for (const id of ids) { complete(x, id); complete(y, id) }
  const last = ids[ids.length - 1]
  assert.ok(C.courseCompleted(x, last, false)); assert.ok(C.courseCompleted(y, last, false))
  assert.equal(C.courseCompleted(x, last, false), null)
})

test('unknown lessons and odd input are quietly ignored', async () => {
  const uid = await learner('f@example.com')
  for (const bad of ['', 'nope', null, undefined, 5]) assert.equal(C.courseCompleted(uid, bad, false), null)
})

test('the screen is told through the real completion channel, once, and the lesson still completes', async () => {
  const M = 'excel'                                    // a course with no mastery requirements, so the real handler completes its lessons
  const uid = await learner('g@example.com'); const ids = lessons(M)
  const sent = []
  const call = (lid) => app.handlers.get('lessons:complete')({ sender: { send: (ch, p) => sent.push([ch, p]) } }, { userId: uid, lessonId: lid, timeSpentS: 1 })
  const last = ids[ids.length - 1]
  for (const id of ids.slice(0, -1)) { complete(uid, id); const r = await call(id); assert.equal(r.success, true); assert.equal(r.course_complete, null) }
  assert.equal(sent.length, 0, 'no celebration while a lesson is left')
  g().prepare("INSERT OR IGNORE INTO lesson_progress (id, user_id, lesson_id, status) VALUES (?, ?, ?, 'available')").run(`p_${uid}`, uid, last)
  const r = await call(last)
  assert.equal(r.success, true)
  assert.deepEqual(r.course_complete, { module: M, lessons: ids.length })
  assert.deepEqual(sent, [['course:complete', { module: M, lessons: ids.length }]])
  assert.equal(g().prepare("SELECT status s FROM lesson_progress WHERE user_id=? AND lesson_id=?").get(uid, last).s, 'complete')
  const again = await call(last)
  assert.equal(again.success, true); assert.equal(again.course_complete, null); assert.equal(sent.length, 1, 'a repeat sends nothing')
  const noSender = await app.handlers.get('lessons:complete')({ sender: {} }, { userId: uid, lessonId: ids[0], timeSpentS: 1 })
  assert.equal(noSender.success, true, 'a missing window never stops a lesson completing')
})

test('the screen: one listener in the app shell, 5 seconds, closable, never blocks clicks, calm with reduced motion', () => {
  const c = src('src/components/ui/Celebration.tsx')
  assert.match(c, /CELEBRATION_MS = 5000/)
  assert.match(c, /pointerEvents: 'none'/)
  assert.match(c, /prefers-reduced-motion/)
  assert.match(c, /e\.key === 'Escape'/)
  assert.match(c, /onCourseComplete/)
  assert.match(src('src/components/layout/AppShell.tsx'), /<Celebration \/>/)
  assert.match(src('electron/preload.ts'), /ipcRenderer\.on\('course:complete'/)
  assert.match(src('electron/ipc/handlers.ts'), /courseCompleted\(userId, lessonId, wasComplete\)/)
})

test('stress: 25 simultaneous completions of the last lesson celebrate exactly once, and a destroyed window cannot break a lesson', async () => {
  const M = 'excel'
  const uid = await learner('h@example.com'); const ids = lessons(M); const last = ids[ids.length - 1]
  for (const id of ids.slice(0, -1)) complete(uid, id)
  g().prepare("INSERT OR IGNORE INTO lesson_progress (id, user_id, lesson_id, status) VALUES (?, ?, ?, 'available')").run(`p_${uid}`, uid, last)
  const sent = []
  const results = await Promise.all(Array.from({ length: 25 }, () => app.handlers.get('lessons:complete')({ sender: { send: (ch, p) => sent.push([ch, p]) } }, { userId: uid, lessonId: last, timeSpentS: 1 })))
  assert.ok(results.every((r) => r.success), 'every call succeeds')
  assert.equal(results.filter((r) => r.course_complete).length, 1, 'exactly one call is told the course is done')
  assert.equal(sent.length, 1)
  // a window that is already gone throws when sent to: the lesson must still complete
  const uid2 = await learner('i@example.com')
  for (const id of ids.slice(0, -1)) complete(uid2, id)
  g().prepare("INSERT OR IGNORE INTO lesson_progress (id, user_id, lesson_id, status) VALUES (?, ?, ?, 'available')").run(`p_${uid2}`, uid2, last)
  const r = await app.handlers.get('lessons:complete')({ sender: { send() { throw new Error('Object has been destroyed') } } }, { userId: uid2, lessonId: last, timeSpentS: 1 })
  assert.equal(r.success, true)
  assert.equal(g().prepare('SELECT status s FROM lesson_progress WHERE user_id=? AND lesson_id=?').get(uid2, last).s, 'complete')
})

test('stress: a course with every lesson done but one that does not exist for this learner never celebrates early; two courses queue separately', async () => {
  const uid = await learner('j@example.com')
  const a = lessons('excel'); const b = lessons('powerbi')
  for (const id of a.slice(0, -1)) complete(uid, id)
  assert.equal(C.courseCompleted(uid, a[a.length - 1], false), null, 'a lesson not yet complete in the database cannot finish a course')
  for (const id of [...a, ...b]) complete(uid, id)
  assert.deepEqual(C.courseCompleted(uid, a[a.length - 1], false), { module: 'excel', lessons: a.length })
  assert.deepEqual(C.courseCompleted(uid, b[b.length - 1], false), { module: 'powerbi', lessons: b.length })
})
