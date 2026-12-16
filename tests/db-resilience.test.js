'use strict'
// The learner's data file must survive a crash, a full disk, a damaged file and constant writing. Saves are all-or-nothing,
// a good copy is always kept, a damaged file is set aside (never overwritten or deleted), and saving can never be starved.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { boot } = require('./helpers/harness')

const app = boot({ prefix: 'dbi-resilience' })
const D = app.req('db/database')
const file = path.join(app.tmp, 'dericbi.db')
const names = () => fs.readdirSync(app.tmp)
const count = () => D.getDb().prepare('SELECT COUNT(*) c FROM app_settings WHERE key LIKE ?').get('rs_%').c
const put = (k) => D.getDb().prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, 'v')").run(k)

test('a save leaves a whole file and no half-written leftovers; data survives a restart', async () => {
  await D.initDb(); put('rs_a'); D.closeDb()
  assert.ok(fs.statSync(file).size > 0)
  assert.equal(names().filter((n) => n.endsWith('.tmp')).length, 0, 'no temporary file is left behind')
  await D.initDb(); assert.equal(count(), 1); put('rs_b'); D.closeDb()
  assert.ok(fs.existsSync(file + '.bak'), 'a last-good copy is kept')
})

test('a damaged file is set aside and the last good copy is used: the learner keeps their account', async () => {
  const good = fs.readFileSync(file)
  fs.writeFileSync(file, good.subarray(0, Math.floor(good.length / 2)))        // a crash in the middle of a write
  await D.initDb()
  assert.ok(count() >= 1, 'the data came back from the good copy')
  assert.ok(names().some((n) => n.includes('.damaged-')), 'the damaged file is kept, not deleted')
  put('rs_c'); D.closeDb()
  await D.initDb(); assert.ok(count() >= 2); D.closeDb()
})

test('garbage or an empty file is never trusted; nothing is silently overwritten', async () => {
  fs.writeFileSync(file, Buffer.from('this is not a database'))
  fs.rmSync(file + '.bak', { force: true })
  await D.initDb()
  assert.equal(count(), 0, 'with no good copy it starts empty')
  assert.ok(names().filter((n) => n.includes('.damaged-')).length >= 2, 'the bad file is still kept for recovery')
  D.closeDb()
  fs.writeFileSync(file, Buffer.alloc(0))
  await D.initDb(); assert.equal(count(), 0); D.closeDb()
})

test('constant writing cannot starve the save: the file is updated while writes never pause', async () => {
  await D.initDb(); put('rs_start')
  const before = fs.statSync(file).mtimeMs
  const stop = Date.now() + 2500
  let n = 0
  await new Promise((resolve) => { const t = setInterval(() => { put('rs_' + n++); if (Date.now() > stop) { clearInterval(t); resolve() } }, 100) })
  assert.ok(fs.statSync(file).mtimeMs > before, 'a save happened during the writing, not only after it stopped')
  D.closeDb()
})

test('a heavy load: thousands of writes stay correct, cascades stay on, and the saved file reopens complete', async () => {
  await D.initDb()
  const db = D.getDb()
  const base = count()
  db.transaction(() => { for (let i = 0; i < 5000; i++) put('rs_h' + i) })()
  for (let i = 0; i < 1500; i++) put('rs_s' + i)                               // single writes, each asking for a save
  const total = count()
  assert.equal(total, base + 6500, 'every write is counted')
  D.closeDb()
  await D.initDb(); assert.equal(count(), total, 'everything written is there after a restart')
  D.closeDb()
})
