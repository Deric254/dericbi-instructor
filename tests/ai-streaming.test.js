'use strict'
// The tutor's answer appears as it is written: pieces arrive while the provider is still talking, a stalled or
// broken stream moves on to the next provider (starting the answer again), long chats only send the latest messages,
// and nothing changes for callers that do not ask for a stream. Network faked: real stream parsing, no internet.
const test = require('node:test')
const assert = require('node:assert/strict')
const { boot, makeLearner, src } = require('./helpers/harness')

const h = boot({ prefix: 'dbi-stream', electron: { safeStorage: { isEncryptionAvailable: () => false } } })
const UID = 'st-user'
let db, AI, seen

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
const sse = (events, { tail = '', then = null } = {}) => {
  const enc = new TextEncoder()
  let i = 0
  const body = new ReadableStream({
    async pull(c) {
      if (i < events.length) { c.enqueue(enc.encode(events[i++])); return }
      if (then === 'hang') return new Promise(() => {})
      if (then === 'drop') { c.error(new Error('socket hang up')); return }
      if (tail) c.enqueue(enc.encode(tail))
      c.close()
    },
  })
  return { ok: true, status: 200, body, json: async () => { throw new Error('not json') } }
}
const oa = (t) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`
const gm = (t) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\n\n`
const fakeFetch = (handler) => { seen = []; global.fetch = async (url, opts) => { seen.push({ url: String(url), body: opts?.body ? JSON.parse(opts.body) : null }); return handler(String(url), opts) } }
const models = (url, id = 'm1') => url.endsWith('/models') || url.includes('/models?') ? json(200, { data: [{ id }], models: [{ name: `models/${id}`, supportedGenerationMethods: ['generateContent'] }] }) : null
const useProvider = (p) => db.getDb().prepare("INSERT INTO app_settings (key, value) VALUES ('ai_provider', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(p)
const ask = (extra = {}) => AI.chat({ userId: UID, message: 'explain a join', history: [], context: { type: 'general' }, ...extra })

test.before(async () => {
  db = h.req('db/database'); await db.initDb()
  await h.req('services/setup.service').runFirstTimeSetup(() => {})
  makeLearner(h, db, UID)
  AI = h.req('services/ai.service')
  AI.saveApiKey(UID, 'groq', 'k1'); AI.saveApiKey(UID, 'xai', 'k2'); AI.saveApiKey(UID, 'gemini', 'k3')
})

test('an OpenAI-style answer arrives piece by piece and is returned whole', async () => {
  useProvider('groq')
  fakeFetch((url) => models(url) ?? sse([oa('A join '), oa('combines '), oa('two tables.'), 'data: [DONE]\n\n']))
  const got = []
  const r = await ask({ onDelta: (t) => got.push(t) })
  assert.equal(r.success, true, r.error)
  assert.deepEqual(got, ['A join ', 'combines ', 'two tables.'])
  assert.equal(r.message, 'A join combines two tables.')
  assert.equal(seen.find((x) => x.body?.messages).body.stream, true, 'a stream was asked for')
})

test('a Gemini answer streams too, and lines split across network chunks are put back together', async () => {
  useProvider('gemini')
  const whole = gm('Hello ') + gm('from Gemini')
  const cut = Math.floor(whole.length / 2)
  fakeFetch((url) => models(url) ?? sse([whole.slice(0, cut), whole.slice(cut)]))
  const got = []
  const r = await ask({ onDelta: (t) => got.push(t) })
  assert.equal(r.message, 'Hello from Gemini')
  assert.equal(got.join(''), 'Hello from Gemini')
  assert.ok(seen.some((x) => x.url.includes(':streamGenerateContent?alt=sse')))
})

test('without a stream request nothing changes: one JSON answer, no stream flag', async () => {
  useProvider('groq')
  fakeFetch((url) => models(url) ?? json(200, { choices: [{ message: { content: 'plain answer' } }] }))
  const r = await ask()
  assert.equal(r.message, 'plain answer')
  assert.equal(seen.find((x) => x.body?.messages).body.stream, undefined)
})

test('a provider that cannot stream still works when a stream was asked for', async () => {
  useProvider('groq')
  fakeFetch((url) => models(url) ?? json(200, { choices: [{ message: { content: 'whole answer' } }] }))
  const got = []
  const r = await ask({ onDelta: (t) => got.push(t) })
  assert.equal(r.message, 'whole answer')
  assert.deepEqual(got, [], 'no pieces, but the answer still arrives')
})

test('a stream that breaks part-way starts the answer again on the next provider', async () => {
  useProvider('groq')
  fakeFetch((url) => models(url) ?? (url.includes('groq.com') ? sse([oa('Half an ans')], { then: 'drop' }) : sse([oa('Full answer from Grok')])))
  const events = []
  const r = await ask({ onDelta: (t) => events.push(['d', t]), onReset: () => events.push(['reset']) })
  assert.equal(r.success, true, r.error)
  assert.equal(r.provider, 'xai')
  assert.equal(r.message, 'Full answer from Grok')
  assert.deepEqual(events, [['d', 'Half an ans'], ['reset'], ['d', 'Full answer from Grok']])
})

test('a stream that goes quiet is given up on, not waited for', async () => {
  useProvider('groq')
  const keep = AI.aiLimits.streamIdleMs
  AI.aiLimits.streamIdleMs = 150
  try {
    fakeFetch((url) => models(url) ?? (url.includes('groq.com') ? sse([oa('Start')], { then: 'hang' }) : sse([oa('Recovered')])))
    const t0 = Date.now()
    const r = await ask({ onDelta: () => {}, onReset: () => {} })
    assert.equal(r.message, 'Recovered')
    assert.ok(Date.now() - t0 < 5000)
  } finally { AI.aiLimits.streamIdleMs = keep }
})

test('when every provider fails mid-stream the learner gets the kind message and nothing is saved', async () => {
  fakeFetch((url) => models(url) ?? sse([oa('part')], { then: 'drop' }))
  const before = db.getDb().prepare('SELECT COUNT(*) n FROM ai_messages').get().n
  const r = await ask({ onDelta: () => {}, onReset: () => {} })
  assert.equal(r.success, false)
  assert.equal(r.unavailable, true)
  assert.equal(db.getDb().prepare('SELECT COUNT(*) n FROM ai_messages').get().n, before)
})

test('odd lines in a stream (comments, keep-alives, junk, an empty delta) are ignored', async () => {
  useProvider('groq')
  fakeFetch((url) => models(url) ?? sse([': keep-alive\n\n', 'event: ping\n\n', 'data: {not json\n\n', oa(''), oa('ok'), 'data: {"choices":[]}\n\n', 'data: [DONE]\n\n', oa('after done')]))
  assert.equal((await ask({ onDelta: () => {} })).message, 'ok')
})

test('a long chat sends only the latest messages, starting on the learner, and the saved chat is untouched', async () => {
  useProvider('groq')
  const history = Array.from({ length: 31 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `m${i}` }))
  fakeFetch((url) => models(url) ?? json(200, { choices: [{ message: { content: 'fine' } }] }))
  await ask({ history })
  const sent = seen.find((x) => x.body?.messages).body.messages
  assert.equal(sent[0].role, 'system')
  const chat = sent.slice(1, -1)
  assert.ok(chat.length <= AI.aiLimits.historyMessages)
  assert.equal(chat[0].role, 'user')
  assert.equal(chat.at(-1).content, 'm30', 'the newest messages are the ones kept')
  assert.equal(sent.at(-1).content, 'explain a join')
  assert.deepEqual(AI.recentHistory([]), [])
  assert.deepEqual(AI.recentHistory(null), [])
  assert.deepEqual(AI.recentHistory([{ role: 'assistant', content: 'only me' }]), [])
  assert.equal(AI.recentHistory([{ role: 'assistant', content: 'x' }, { role: 'user', content: 'y' }])[0].content, 'y')
})

test('the window shows the answer as it arrives: the channel, the listener and the live message are wired', () => {
  const handlers = src('electron/ipc/handlers.ts')
  assert.match(handlers, /safeHandle\('ai:chat', async \(event, params\)/)
  assert.match(handlers, /event\.sender\.send\('ai:chunk'/)
  assert.match(src('electron/preload.ts'), /ipcRenderer\.on\('ai:chunk'/)
  const hook = src('src/hooks/useInstructor.ts')
  assert.match(hook, /window\.api\.ai\.onChunk\(/)
  assert.match(hook, /streamId,\n/)
  assert.match(hook, /stop\(\)/, 'the listener is removed when the answer ends')
  assert.match(src('src/components/ui/InstructorPanel.tsx'), /messages\[messages\.length - 1\]\?\.role !== 'assistant'/, 'the thinking dots go once words appear')
})
