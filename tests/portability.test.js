'use strict'
// Moving to another computer: everything a learner has built (progress, notes, tutor chats, profile, their own
// databases) goes into one file and comes back whole in a fresh account. Nothing secret travels, restoring twice
// adds nothing, and a damaged or hostile file is refused or skipped safely.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { bootWithIpc } = require('./helpers/ipc')
const { makeLearner } = require('./helpers/harness')

const app = bootWithIpc({ prefix: 'dbi-portable' })
let db, B, U
test.before(async () => {
  db = await app.start()
  B = app.req('services/backup.service')
  U = app.req('services/userdb.service')
  for (const id of ['old', 'fresh', 'fresh2', 'fresh3']) makeLearner(app, db, id, `${id}@x.com`)
})

const g = () => db.getDb()
const one = (sql, ...a) => g().prepare(sql).get(...a)

async function build() {
  g().prepare("UPDATE users SET experience_level='analyst', learning_goals='[\"data analyst\",\"start a business\"]' WHERE id='old'").run()
  g().prepare("INSERT INTO lesson_progress (id, user_id, lesson_id, status, completed_at, time_spent_s) VALUES ('p1','old','de-foundations','complete',datetime('now'),600) ON CONFLICT(user_id, lesson_id) DO UPDATE SET status='complete', completed_at=datetime('now'), time_spent_s=600").run()
  await app.invoke('notes:save', { userId: 'old', lessonId: 'de-foundations', body: 'Use this for the Imara stock report.' })
  g().prepare("INSERT INTO ai_conversations (id, user_id, context, context_id) VALUES ('c1','old','lesson','de-foundations')").run()
  g().prepare("INSERT INTO ai_messages (id, conversation_id, role, content) VALUES ('m1','c1','user','What is a primary key?'),('m2','c1','assistant','A column that identifies a row.')").run()
  // a real database the learner built in My Databases
  const made = await U.createUserDatabase('old', 'Shop stock')
  assert.equal(made.success, true)
  const SQL = await app.req('services/sql.service').getSqlJs()
  const mine = new SQL.Database()
  mine.run("CREATE TABLE stock (item TEXT, qty INTEGER); INSERT INTO stock VALUES ('wire', 40), ('nails', 12);")
  const file = (await U.exportUserDatabasePath('old', made.database.id)).path
  fs.writeFileSync(file, Buffer.from(mine.export())); mine.close()
}

test('a new computer gets the learner back: progress, notes, tutor chats, profile and their own database', async () => {
  await build()
  const text = JSON.stringify(B.exportProgress('old'))
  const backup = JSON.parse(text)                       // what is saved to the file and read back
  assert.equal(B.importProgress('fresh', backup).success, true)

  assert.equal(one("SELECT status FROM lesson_progress WHERE user_id='fresh' AND lesson_id='de-foundations'").status, 'complete')
  assert.equal((await app.invoke('notes:get', { userId: 'fresh', lessonId: 'de-foundations' })).body, 'Use this for the Imara stock report.')
  const profile = one("SELECT experience_level, learning_goals FROM users WHERE id='fresh'")
  assert.deepEqual([profile.experience_level, profile.learning_goals], ['analyst', '["data analyst","start a business"]'])
  const msgs = g().prepare("SELECT m.role, m.content FROM ai_messages m JOIN ai_conversations c ON c.id = m.conversation_id WHERE c.user_id='fresh' ORDER BY m.id").all()
  assert.deepEqual(msgs.map((m) => m.content), ['What is a primary key?', 'A column that identifies a row.'])

  const dbs = await U.listUserDatabases('fresh')
  assert.equal(dbs.length, 1)
  assert.deepEqual([dbs[0].name, dbs[0].table_count], ['Shop stock', 1])
  const SQL = await app.req('services/sql.service').getSqlJs()
  const copy = new SQL.Database(fs.readFileSync((await U.exportUserDatabasePath('fresh', dbs[0].id)).path))
  assert.deepEqual(copy.exec('SELECT item, qty FROM stock ORDER BY item')[0].values, [['nails', 12], ['wire', 40]], 'the rows came with it')
  copy.close()

  // the old learner is untouched, and nothing secret is in the file
  assert.equal((await U.listUserDatabases('old')).length, 1)
  assert.doesNotMatch(text, /password_hash|api_key|encrypted_key|licen[cs]e/i)
})

test('restoring the same file again adds nothing, and never overwrites what was done since', async () => {
  const backup = JSON.parse(JSON.stringify(B.exportProgress('old')))
  await app.invoke('notes:save', { userId: 'fresh', lessonId: 'de-foundations', body: 'Edited on the new computer.' })
  g().prepare("UPDATE users SET experience_level='senior' WHERE id='fresh'").run()
  const r = B.importProgress('fresh', backup)
  assert.equal(r.success, true)
  assert.equal((await U.listUserDatabases('fresh')).length, 1, 'no second copy of the database')
  assert.equal(one("SELECT COUNT(*) c FROM ai_messages m JOIN ai_conversations c ON c.id=m.conversation_id WHERE c.user_id='fresh'").c, 2)
  assert.equal((await app.invoke('notes:get', { userId: 'fresh', lessonId: 'de-foundations' })).body, 'Edited on the new computer.')
  assert.equal(one("SELECT experience_level e FROM users WHERE id='fresh'").e, 'senior', 'a choice made here is kept')
})

test('a backup from the earlier version, with none of the new parts, still restores', () => {
  const old = { format: 'dericbi-progress', version: 1, tables: { lesson_progress: [{ id: 'x', lesson_id: 'de-foundations', status: 'complete' }] } }
  assert.equal(B.importProgress('fresh2', old).success, true)
  assert.equal(one("SELECT status FROM lesson_progress WHERE user_id='fresh2' AND lesson_id='de-foundations'").status, 'complete')
})

test('damaged or hostile parts are skipped and counted, and the rest still restores', async () => {
  const bad = JSON.parse(JSON.stringify(B.exportProgress('old')))
  bad.databases = [
    { id: 'a', name: 'Not sqlite', data_b64: Buffer.from('this is not a database file').toString('base64') },
    { id: 'b', name: '../../escape', data_b64: '' },
    { id: 'c', name: 'x'.repeat(200), data_b64: bad.databases[0].data_b64 },
    null, 5, { id: 7, name: 'n', data_b64: 'x' },
    bad.databases[0],
  ]
  bad.tables.ai_messages.push({ id: 'z', conversation_id: 'no-such-conversation', role: 'user', content: 'orphan' }, { id: 'y', conversation_id: 'c1', role: 'hacker', content: 'x' }, null)
  bad.profile = { experience_level: 'god-mode', learning_goals: '{"not":"a list"}' }
  const r = B.importProgress('fresh3', bad)
  assert.equal(r.success, true)
  assert.ok(r.skipped >= 8, `skipped ${r.skipped}`)
  const dbs = await U.listUserDatabases('fresh3')
  assert.deepEqual(dbs.map((d) => d.name), ['Shop stock'], 'only the genuine database came in')
  assert.equal(one("SELECT COUNT(*) c FROM ai_messages WHERE content = 'orphan'").c, 0)
  assert.equal(one("SELECT COUNT(*) c FROM ai_messages WHERE role = 'hacker'").c, 0)
  assert.equal(one("SELECT experience_level e FROM users WHERE id='fresh3'").e, 'beginner', 'a bad profile is ignored')
})

test('a learner cannot receive another learner\'s tutor chat by naming its id', () => {
  g().prepare("INSERT INTO ai_conversations (id, user_id, context) VALUES ('bk_fresh_c9','old','general')").run()
  const sneaky = { format: 'dericbi-progress', version: 1, tables: { ai_messages: [{ id: 'q', conversation_id: 'c9', role: 'user', content: 'injected' }] } }
  B.importProgress('fresh', sneaky)
  assert.equal(one("SELECT COUNT(*) c FROM ai_messages WHERE content = 'injected'").c, 0)
})

test('databases too big for the file are counted, not silently lost', async () => {
  const dbs = U.databasesForBackup('old', 1)         // a budget of one byte fits nothing
  assert.deepEqual([dbs.items.length, dbs.skipped], [0, 1])
  const all = U.databasesForBackup('old', 16 * 1024 * 1024)
  assert.deepEqual([all.items.length, all.skipped], [1, 0])
})

test('the screens say how to move: Settings explains it, and the first-run Dashboard offers Restore', () => {
  const { src } = require('./helpers/harness')
  assert.match(src('src/pages/Settings.tsx'), /create your account, and choose Restore from a file/)
  const dash = src('src/pages/Dashboard.tsx')
  assert.match(dash, /Restore my progress from a file/)
  assert.match(dash, /progress_backup\.import\(user\.id\)/)
})
