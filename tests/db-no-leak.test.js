'use strict'
// sql.js 1.14 leaks a little WebAssembly stack on every Database.exec() and dies with "memory access out of bounds" after ~327k calls.
// The app's database wrapper must therefore never use exec() on its hot path. This test runs more queries than that limit.
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { queryRows } = require('../dist-electron/db/query-rows')

test('queryRows survives 400,000 calls and returns the same shape as exec', async () => {
  const init = require('sql.js')
  const SQL = await init()
  const db = new SQL.Database()
  db.run('CREATE TABLE t(a INTEGER, b TEXT); INSERT INTO t VALUES (1,\'x\'),(2,\'y\')')
  assert.deepEqual(queryRows(db, 'SELECT a, b FROM t WHERE a >= ? ORDER BY a', [2]), [{ columns: ['a', 'b'], values: [[2, 'y']] }])
  assert.deepEqual(queryRows(db, 'SELECT a FROM t WHERE a > 99'), [])
  for (let i = 0; i < 400000; i++) queryRows(db, 'SELECT changes()')
  assert.equal(queryRows(db, 'SELECT COUNT(*) FROM t')[0].values[0][0], 2)
  db.close()
})

test('the database wrapper reads rows through queryRows, never db.exec', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'electron', 'db', 'database.ts'), 'utf8')
  assert.ok(!/_db\.exec\(/.test(src), 'database.ts must not call _db.exec (leaks wasm memory)')
})
