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

test('dragging a divider far past a panel\'s minimum hides it; an ordinary resize never does', () => {
  // 1000px wide area, both panels at least 200px
  assert.equal(L.dragCollapse(500, 1000, 200, 200), null, 'middle')
  assert.equal(L.dragCollapse(200, 1000, 200, 200), null, 'right at the minimum')
  assert.equal(L.dragCollapse(110, 1000, 200, 200), null, 'a good way under the minimum: still a resize')
  assert.equal(L.dragCollapse(100, 1000, 200, 200), null, 'exactly halfway is still a resize')
  assert.equal(L.dragCollapse(99, 1000, 200, 200), 'first', 'pulled to the edge: hide the first panel')
  assert.equal(L.dragCollapse(901, 1000, 200, 200), 'second', 'pushed to the other edge: hide the second panel')
  assert.equal(L.dragCollapse(129, 1000, 260, 200), 'first', 'a bigger minimum asks for a longer pull (under half of it)')
  assert.equal(L.dragCollapse(131, 1000, 260, 200), null)
  assert.equal(L.dragCollapse(800, 1000, 200, 200), null)
  for (const bad of [NaN, Infinity]) assert.equal(L.dragCollapse(bad, 1000, 200, 200), null)
  assert.equal(L.dragCollapse(10, 0, 200, 200), null, 'no measured size yet')
})

test('the same shortcut hides and shows: toggling flips only the chosen panel', () => {
  assert.equal(L.toggleCollapsed(null, 'first'), 'first')
  assert.equal(L.toggleCollapsed('first', 'first'), null)
  assert.equal(L.toggleCollapsed('first', 'second'), 'second', 'hiding the other panel swaps, so both can never be hidden')
  assert.equal(L.toggleCollapsed('second', 'second'), null)
})

test('the buttons stay out of sight until a divider is pointed at, with keyboard and drag ways in', () => {
  const s = src('src/components/ui/SplitPane.tsx')
  assert.match(s, /opacity: reveal \|\| collapsed \? 1 : 0/, 'hidden until pointed at, focused, or a panel is hidden')
  assert.match(s, /onPointerEnter=\{\(\) => setHot\(true\)\}/)
  assert.match(s, /e\.code === 'BracketLeft'/); assert.match(s, /e\.code === 'BracketRight'/)
  assert.match(s, /e\.key === '\['/); assert.match(s, /e\.key === '\]'/)
  assert.match(s, /dragCollapse\(/)
  assert.match(s, /data-split-id=\{id\}/, 'a shortcut acts on the split under the pointer')
  assert.match(src('src/pages/Settings.tsx'), /Alt\+\[/, 'Settings tells the learner the shortcut')
})
