'use strict'
// An install made before notes existed (schema v10) opens with the new version: the notes table appears,
// the schema moves to v11, and every student's existing work is exactly as it was.
const test = require('node:test')
const assert = require('node:assert/strict')
const { boot, makeLearner } = require('./helpers/harness')

const h = boot({ prefix: 'dbi-upgrade-notes' })

test('opening a v10 database adds lesson_notes, records v11 and loses nothing', async () => {
  const db = h.req('db/database'); await db.initDb()
  await h.req('services/setup.service').runFirstTimeSetup(() => {})
  makeLearner(h, db, 'S')
  const g0 = db.getDb()
  g0.prepare("UPDATE lesson_progress SET status='complete', time_spent_s=99 WHERE user_id='S' AND lesson_id = (SELECT lesson_id FROM lesson_progress WHERE user_id='S' LIMIT 1)").run()
  const snap = () => db.getDb().prepare("SELECT lesson_id, status, time_spent_s FROM lesson_progress WHERE user_id='S' ORDER BY lesson_id").all()
  const before = snap()

  // make it look like an install from before this version
  g0.exec('DROP TABLE lesson_notes')
  g0.exec('DELETE FROM schema_migrations WHERE version = 11')
  db.closeDb()

  await db.initDb()
  const g = db.getDb()
  assert.ok(g.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='lesson_notes'").get(), 'the notes table was created')
  assert.equal(g.prepare('SELECT MAX(version) v FROM schema_migrations').get().v, 11)
  assert.deepEqual(snap(), before, 'existing progress is untouched')

  const { saveNote, getNote } = h.req('services/lesson-notes')
  const lessonId = g.prepare('SELECT id FROM lessons LIMIT 1').get().id
  assert.deepEqual(saveNote('S', lessonId, 'works after the upgrade'), { success: true })
  assert.equal(getNote('S', lessonId).body, 'works after the upgrade')
})
