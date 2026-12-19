const test = require('node:test')
const assert = require('node:assert')
const { requireTs } = require('./helpers/ts')

const { GUIDE_SECTIONS, guideHtml, esc } = requireTs('src/lib/guide.ts')
const { ABOUT } = requireTs('src/lib/about.ts')
const { PAY } = requireTs('src/lib/pay.ts')
const { SUPPORT_WHATSAPP } = requireTs('src/lib/contact.ts')
const fs = require('fs'), path = require('path')
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')

test('guide sections are complete and unique', () => {
  const ids = GUIDE_SECTIONS.map(s => s.id)
  assert.strictEqual(new Set(ids).size, ids.length)
  for (const s of GUIDE_SECTIONS) { assert.ok(s.title && s.body.length > 0, s.id) }
})

test('plan prices come from PAY and contacts are the existing ones', () => {
  const act = GUIDE_SECTIONS.find(s => s.id === 'activate').body.join(' ')
  for (const p of Object.values(PAY.plans)) assert.ok(act.includes(`${p.name}: $${p.amount}`))
  assert.strictEqual(ABOUT.whatsapp, SUPPORT_WHATSAPP)
  assert.strictEqual(ABOUT.email, PAY.email)
})

test('downloadable html is standalone, escaped, and carries the version', () => {
  const html = guideHtml('9.9.9')
  assert.ok(html.startsWith('<!DOCTYPE html>') && html.includes('version 9.9.9'))
  assert.ok(!/<script/i.test(html))
  assert.strictEqual(esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;')
  for (const s of GUIDE_SECTIONS) assert.ok(html.includes(`id="${s.id}"`))
})

test('guide is wired into sign-in, register, activation and settings', () => {
  assert.ok(read('src/pages/AuthScreen.tsx').includes('<GuideLinks />'))
  assert.ok(read('src/pages/LicenceGate.tsx').includes('<GuideLinks />'))
  assert.ok(read('src/pages/Settings.tsx').includes('<GuideModal'))
})

test('the guide never reports an error when the version is unavailable (signed-out / not activated screens)', () => {
  const src = read('src/components/ui/GuideModal.tsx')
  assert.ok(!/reportApiError/.test(src))
  assert.match(src, /getVersion\?\.\(\)/)
})
