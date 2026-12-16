'use strict'
// Moving to another computer: one passphrase-locked file brings back the account (same email and password), progress,
// notes, AI keys and settings, and signs the learner straight in. The file is unreadable without the passphrase, any
// change to it is noticed, a hostile file cannot create a bad account, and nothing is ever overwritten.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { bootWithIpc } = require('./helpers/ipc')
const { src } = require('./helpers/harness')

const app = bootWithIpc({ prefix: 'dbi-transfer' })
let db, T, Auth, Ai
const PASS = 'correct horse battery'
const g = () => db.getDb()
const one = (sql, ...a) => g().prepare(sql).get(...a)

test.before(async () => {
  db = await app.start()
  T = app.req('services/transfer.service'); Auth = app.req('services/auth.service'); Ai = app.req('services/ai.service')
})

async function learner() {
  const r = await Auth.register({ name: 'Deric K', email: 'deric@example.com', password: 'Secret#123', experience_level: 'analyst', learning_goals: ['data analyst'] })
  assert.equal(r.success, true)
  const id = r.user.id
  Auth.setSecurityQuestion(id, 'First pet?', 'Rex')
  Ai.saveApiKey(id, 'gemini', 'AIza-test-key-123456')
  g().prepare("INSERT INTO app_settings (key, value) VALUES ('ai_provider','gemini') ON CONFLICT(key) DO UPDATE SET value='gemini'").run()
  g().prepare("UPDATE lesson_progress SET status='complete', completed_at=datetime('now'), time_spent_s=77 WHERE user_id=? AND lesson_id=(SELECT lesson_id FROM lesson_progress WHERE user_id=? ORDER BY lesson_id LIMIT 1)").run(id, id)
  await app.invoke('notes:save', { userId: id, lessonId: one('SELECT lesson_id l FROM lesson_progress WHERE user_id=? ORDER BY lesson_id LIMIT 1', id).l, body: 'my note' })
  return id
}

// ── the lock ──
test('a sealed value opens only with the right passphrase, and any change to the file is noticed', async () => {
  const text = await T.seal({ hello: 'world', n: [1, 2, 3] }, PASS)
  assert.doesNotMatch(text, /hello|world/, 'the content is not readable in the file')
  assert.deepEqual((await T.open(text, PASS)).value, { hello: 'world', n: [1, 2, 3] })
  for (const wrong of ['', 'wrong passphrase', PASS + ' ', undefined, null, 5]) assert.equal((await T.open(text, wrong)).ok, false)
  const env = JSON.parse(text)
  for (const field of ['data', 'tag', 'iv', 'salt']) {
    const bytes = Buffer.from(env[field], 'base64'); bytes[0] ^= 1
    assert.equal((await T.open(JSON.stringify({ ...env, [field]: bytes.toString('base64') }), PASS)).ok, false, `a changed ${field} is refused`)
  }
  assert.equal(JSON.parse(await T.seal({}, PASS)).salt === env.salt, false, 'a new salt every time')
})

test('files that are not a backup, or ask for absurd settings, are refused quickly and safely', async () => {
  const sealed = JSON.parse(await T.seal({ a: 1 }, PASS))
  const bad = [ 'not json', '[]', '{}', '5', JSON.stringify({ ...sealed, format: 'other' }), JSON.stringify({ ...sealed, version: 99 }),
    JSON.stringify({ ...sealed, N: 1 << 30 }), JSON.stringify({ ...sealed, N: 3 }), JSON.stringify({ ...sealed, r: 1000 }), JSON.stringify({ ...sealed, data: '***' }),
    JSON.stringify({ ...sealed, iv: 'AAAA' }) ]
  const t0 = Date.now()
  for (const b of bad) assert.equal((await T.open(b, PASS)).ok, false)
  assert.ok(Date.now() - t0 < 3000, 'no expensive key derivation for a hostile file')
})

test('a passphrase shorter than 8 characters is refused when making a backup', async () => {
  for (const p of ['', 'short', 'seven77', null, undefined, 12345678]) assert.equal((await T.exportTransfer('nobody', p)).success, false)
})

// ── the move ──
test('on the new computer: restore, sign in with the same password, and everything is there', async () => {
  const id = await learner()
  const made = await T.exportTransfer(id, PASS)
  assert.equal(made.success, true)
  assert.doesNotMatch(made.text, /deric@example\.com|AIza|Secret/, 'no account detail or key is readable in the file')

  // the other computer has none of it: remove the account here (its rows go with it)
  g().prepare('DELETE FROM users WHERE id = ?').run(id)
  g().prepare("DELETE FROM api_keys WHERE user_id = ?").run(id)
  assert.equal(one('SELECT COUNT(*) c FROM users WHERE email = ?', 'deric@example.com').c, 0)

  const wrong = await T.restoreTransfer(made.text, 'not the passphrase')
  assert.equal(wrong.success, false)
  assert.equal(one('SELECT COUNT(*) c FROM users').c, 0, 'a wrong passphrase creates nothing')

  const r = await T.restoreTransfer(made.text, PASS)
  assert.equal(r.success, true)
  assert.equal(r.user.email, 'deric@example.com'); assert.equal(r.user.id, id, 'the same account id')
  assert.equal(Auth.validateSession(r.token).id, id, 'signed straight in')

  assert.equal((await Auth.login({ email: 'deric@example.com', password: 'Secret#123' })).success, true, 'the same password still works')
  assert.equal((await Auth.login({ email: 'deric@example.com', password: 'Other#123' })).success, false)
  assert.equal(Ai.getApiKey(id, 'gemini'), 'AIza-test-key-123456', 'the AI key came back and is stored for this computer')
  assert.equal(one("SELECT value v FROM app_settings WHERE key='ai_provider'").v, 'gemini')
  assert.equal(one('SELECT experience_level e FROM users WHERE id=?', id).e, 'analyst')
  assert.equal(one("SELECT COUNT(*) c FROM lesson_progress WHERE user_id=? AND status='complete'", id).c, 1)
  assert.equal(one('SELECT body FROM lesson_notes WHERE user_id=?', id).body, 'my note')
  assert.equal((await Auth.resetPasswordWithAnswer({ email: 'deric@example.com', answer: 'rex', newPassword: 'NewSecret#9' })).success, true, 'the security answer came too')
  assert.ok(one('SELECT COUNT(*) c FROM skill_ratings WHERE user_id=?', id).c >= 6, 'the account is complete, not a shell')
})

test('an email that already has an account here is refused and nothing changes', async () => {
  const sealed = (await T.exportTransfer((await Auth.login({ email: 'deric@example.com', password: 'NewSecret#9' })).user.id, PASS)).text
  const before = one('SELECT COUNT(*) c FROM users').c
  const r = await T.restoreTransfer(sealed, PASS)
  assert.equal(r.success, false)
  assert.match(r.error, /already on this computer/)
  assert.equal(one('SELECT COUNT(*) c FROM users').c, before)
})

test('nothing that belongs to one install or the owner travels: no licence, no sessions, no owner key', async () => {
  const id = one('SELECT id FROM users WHERE email = ?', 'deric@example.com').id
  const { text } = await T.exportTransfer(id, PASS)
  const payload = (await T.open(text, PASS)).value
  assert.deepEqual(Object.keys(payload).sort(), ['account', 'api_keys', 'progress', 'security', 'settings'])
  const flat = JSON.stringify(payload)
  assert.doesNotMatch(flat, /token_hash|installId|install_id|private|owner[-_]?key|licen[cs]e/i)
  assert.ok(!('sessions' in payload.progress.tables))
})

test('a file made with a valid passphrase but bad contents cannot create a bad account', async () => {
  const good = (await T.open((await T.exportTransfer(one('SELECT id FROM users LIMIT 1').id, PASS)).text, PASS)).value
  const before = one('SELECT COUNT(*) c FROM users').c
  const mutate = (fn) => { const p = JSON.parse(JSON.stringify(good)); fn(p); return p }
  const cases = [
    mutate((p) => { p.account.email = 'new1@example.com'; p.account.password_hash = 'plaintext' }),
    mutate((p) => { p.account.email = 'not-an-email' }),
    mutate((p) => { p.account.email = 'new2@example.com'; p.account.name = '' }),
    mutate((p) => { delete p.progress; p.account.email = 'new3@example.com' }),
    { account: null }, 5, null,
  ]
  for (const c of cases) {
    const r = await T.restoreTransfer(await T.seal(c, PASS), PASS)
    assert.equal(r.success, false)
  }
  assert.equal(one('SELECT COUNT(*) c FROM users').c, before, 'no account was created')
})

test('admin rights move only onto an empty computer, and unknown providers and bad settings are dropped', async () => {
  const owner = one('SELECT id FROM users LIMIT 1').id
  const mk = async (email, extra = () => {}) => {
    const p = JSON.parse(JSON.stringify((await T.open((await T.exportTransfer(owner, PASS)).text, PASS)).value))
    p.account.email = email; p.account.id = 'moved-' + email.split('@')[0]; p.account.is_admin = 1; extra(p)
    return T.seal(p, PASS)
  }
  const withOthers = await mk('a1@example.com')
  const emptyInstall = await mk('a2@example.com', (p) => { p.api_keys.push({ provider: '__proto__', key: 'x' }, { provider: 'nope', key: 'y' }); p.settings = { ai_provider: 'x'.repeat(500), evil: 'z' } })

  const r1 = await T.restoreTransfer(withOthers, PASS)
  assert.equal(r1.success, true)
  assert.equal(one('SELECT is_admin a FROM users WHERE email=?', 'a1@example.com').a, 0, 'accounts exist here, so a file promotes nobody')

  g().prepare('DELETE FROM users').run()
  const r2 = await T.restoreTransfer(emptyInstall, PASS)
  assert.equal(r2.success, true)
  assert.equal(one('SELECT is_admin a FROM users WHERE email=?', 'a2@example.com').a, 1, 'the first account on an empty install keeps admin')
  assert.equal(one('SELECT COUNT(*) c FROM api_keys WHERE user_id = ?', r2.user.id).c, 1, 'only the real provider key was kept')
  assert.equal(one("SELECT COUNT(*) c FROM app_settings WHERE key = 'evil'").c, 0)
  assert.notEqual(one("SELECT value v FROM app_settings WHERE key = 'ai_provider'").v.length, 500, 'an oversized setting is ignored')
})

test('the screens: Settings makes the backup, the sign-in screen restores it, and the channels are classed', () => {
  assert.match(src('src/pages/Settings.tsx'), /Move to another computer/)
  assert.match(src('src/pages/Settings.tsx'), /window\.api\.transfer\.export\(userId, pass\)/)
  const auth = src('src/pages/AuthScreen.tsx')
  assert.match(auth, /Restore from a backup/)
  assert.match(auth, /window\.api\.transfer\.restore\(passphrase\)/)
  assert.match(auth, /setToken\(r\.token \?\? null\)/)
  assert.match(src('electron/licensing/licence-gate.ts'), /'transfer:export'/)
  assert.doesNotMatch(src('electron/licensing/licence-gate.ts'), /'transfer:restore'|'transfer:pick'/, 'making an account is a change: refused when the licence is view-only')
})

test('deleting an account removes everything of it even after the database has been saved (cascades stay on)', async () => {
  const r = await Auth.register({ name: 'Cascade Ck', email: 'cascade@example.com', password: 'Secret#123', experience_level: 'beginner', learning_goals: [] })
  assert.equal(r.success, true)
  await new Promise((res) => setTimeout(res, 900))                 // let the debounced save (export) run
  g().prepare('DELETE FROM users WHERE id = ?').run(r.user.id)
  assert.equal(one('SELECT COUNT(*) c FROM skill_ratings WHERE user_id = ?', r.user.id).c, 0)
  assert.equal(one('SELECT COUNT(*) c FROM analyst_ranks WHERE user_id = ?', r.user.id).c, 0)
})
