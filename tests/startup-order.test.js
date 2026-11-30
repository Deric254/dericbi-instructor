'use strict'
// The window must appear before the heavy parts load. If the database, the handlers (every service and all lesson
// content) or the updater are imported at the top of electron/main.ts, the app looks dead for seconds after a
// double-click. This test reads the real file and keeps them out of the top-level imports.
const test = require('node:test')
const assert = require('node:assert/strict')
const { src } = require('./helpers/harness')

test('main.ts shows the splash before loading the database, handlers and updater', () => {
  const main = src('electron/main.ts')
  const topImports = main.split('\n').filter((l) => /^import\s/.test(l)).join('\n')
  for (const heavy of ['./db/database', './ipc/handlers', './services/setup.service', 'electron-updater']) {
    assert.ok(!topImports.includes(heavy), `${heavy} must be loaded after the splash, not imported at the top`)
  }
  const splash = main.indexOf('createSplash()\n  mark(')
  assert.ok(splash > 0, 'the splash is created first')
  assert.ok(main.indexOf("require('./ipc/handlers')") > splash, 'the handlers load after the splash')
  assert.ok(main.indexOf('db().initDb()') > splash, 'the database opens after the splash')
  assert.match(main, /startup\.log/, 'the launch timings are written to startup.log')
})
