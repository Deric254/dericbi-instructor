'use strict'
// The learner must see the splash straight away. The database, the IPC handlers, the content setup and the updater are heavy, so main.ts
// must load them only after the splash is on screen, never as top-level imports.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.ts'), 'utf8').replace(/\r\n/g, '\n') // Windows checkouts use CRLF line endings

test('main.ts shows the splash before loading the database, handlers and updater', () => {
  for (const mod of ['./db/database', './ipc/handlers', './services/setup.service', 'electron-updater']) {
    assert.ok(!new RegExp(`^import [^\\n]* from '${mod.replace(/[./]/g, '\\$&')}'`, 'm').test(main), `${mod} must be loaded after the splash, not imported at the top`)
    assert.ok(main.includes(`await import('${mod}')`), `${mod} is loaded with a dynamic import`)
  }
  const splash = main.indexOf('createSplash()\n  updateSplash')
  assert.ok(splash > 0, 'the splash is created at start-up')
  for (const mod of ['./db/database', './services/setup.service', './ipc/handlers']) {
    assert.ok(main.indexOf(`await import('${mod}')`) > splash, `${mod} is loaded after the splash is shown`)
  }
})
