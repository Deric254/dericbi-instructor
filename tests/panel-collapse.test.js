'use strict'
// Any panel can be hidden to give the other the whole area, and brought back. Hidden panels stay mounted, so what is typed
// or running in them is kept. Saved values that are unreadable never hide anything.
const test = require('node:test')
const assert = require('node:assert/strict')
const { src } = require('./helpers/harness')
const { requireTs } = require('./helpers/ts')
const L = requireTs('src/lib/splitLayout.ts')

test('only "first" or "second" is ever read back as a hidden panel; anything else shows both', () => {
  assert.equal(L.parseCollapsed('first'), 'first')
  assert.equal(L.parseCollapsed('second'), 'second')
  for (const bad of [null, undefined, '', 'both', 'FIRST', 1, {}, '[]']) assert.equal(L.parseCollapsed(bad), null)
})

test('hiding is remembered per split, showing clears it, and missing storage never throws', () => {
  assert.equal(L.readCollapsed('x'), null, 'no browser storage here: nothing hidden, no error')
  assert.doesNotThrow(() => L.writeCollapsed('x', 'first'))
  const store = new Map()
  global.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i], get length() { return store.size } }, dispatchEvent() {} }
  try {
    L.writeCollapsed('a', 'second'); L.writeCollapsed('b', 'first')
    assert.equal(L.readCollapsed('a'), 'second'); assert.equal(L.readCollapsed('b'), 'first'); assert.equal(L.readCollapsed('c'), null)
    L.writeCollapsed('a', null); assert.equal(L.readCollapsed('a'), null)
    L.resetAllLayouts(); assert.equal(L.readCollapsed('b'), null, 'resetting all panel sizes also shows every hidden panel')
  } finally { delete global.window }
})

test('every split has hide/show buttons, keeps both panes mounted, and a reset or double-click shows everything', () => {
  const s = src('src/components/ui/SplitPane.tsx')
  assert.match(s, /aria-label=\{`Hide the \$\{name\}`\}/)
  assert.match(s, /aria-label=\{`Show the \$\{name\}`\}/)
  assert.match(s, /display: 'none'/, 'a hidden panel is hidden, not unmounted')
  assert.match(s, /const reset = \(\) => \{ setCollapsed\(null\)/)
  assert.match(s, /writeCollapsed\(id, null\); setCollapsedState\(null\)/, 'the reset-all event shows hidden panels')
  for (const f of ['src/pages/SqlAcademy.tsx', 'src/pages/StatisticsAcademyFull.tsx']) assert.match(src(f), /secondLabel="AI tutor"/, `${f}: the tutor panel is named`)
})
