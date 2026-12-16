'use strict'
// A page taller than the window must always be reachable. The shell's content area scrolls as a safety net, and the
// Path page (a long list of phases) scrolls itself. A hidden-overflow shell once cut the Path page off with no way to reach the rest.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n')

test('the shell never clips page content: its content area scrolls vertically', () => {
  const shell = read('src/components/layout/AppShell.tsx')
  const main = shell.match(/<main style=\{\{([^}]*)\}\}/)
  assert.ok(main, 'the content area exists')
  assert.match(main[1], /overflowY: 'auto'/)
  assert.doesNotMatch(main[1], /overflow: 'hidden'/)
  assert.match(main[1], /minHeight: 0/, 'a flex child can shrink below its content, so the scrollbar appears')
})

test('the Your Path page scrolls itself', () => {
  assert.match(read('src/pages/Path.tsx'), /height: '100%', overflowY: 'auto'/)
})

test('the three themes can be chosen from Settings as well as the top bar', () => {
  const s = read('src/pages/Settings.tsx')
  assert.match(s, /title="Appearance"/)
  assert.match(s, /THEME_ORDER\.map/)
  assert.match(s, /setTheme\(t\)/)
})
