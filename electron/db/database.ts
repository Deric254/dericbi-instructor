/**
 * database.ts — sql.js version
 * Pure WebAssembly SQLite. Zero native compilation.
 * No Visual Studio. No node-gyp. Works on any Node version.
 */

import { queryRows } from './query-rows'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { CREATE_TABLES, SCHEMA_VERSION } from './schema'

let _db: any = null
let dbPath = ''
let saveTimer: ReturnType<typeof setTimeout> | null = null
let lastBackupAt = 0
const SAVE_DELAY_MS = 600
const BACKUP_EVERY_MS = 10 * 60 * 1000

/** Opens a database file only if it is a whole, healthy SQLite database. Anything else returns null and is never trusted. */
function openHealthy(SQL: any, file: string): any {
  try {
    const buf = fs.readFileSync(file)
    if (buf.length === 0) return null
    const d = new SQL.Database(buf)
    const r = d.exec('PRAGMA quick_check')
    if (r[0]?.values?.[0]?.[0] !== 'ok') { d.close(); return null }
    return d
  } catch { return null }
}

/**
 * Loads the learner's data. A damaged file (power cut, full disk, antivirus) is set aside - never overwritten, never
 * deleted - and the last good copy is used instead, so a crash can cost minutes of work at most, never the account.
 */
function openExisting(SQL: any): any {
  if (!fs.existsSync(dbPath)) return null
  const main = openHealthy(SQL, dbPath)
  if (main) { console.log('[DB] Loaded:', dbPath); return main }
  const kept = `${dbPath}.damaged-${Date.now()}`
  try { fs.renameSync(dbPath, kept); console.error('[DB] The data file was damaged; kept as', kept) } catch (e) { console.error('[DB] Could not set the damaged file aside:', e) }
  const bak = openHealthy(SQL, dbPath + '.bak')
  if (bak) { console.error('[DB] Recovered from the last good copy'); return bak }
  console.error('[DB] No usable copy found; starting empty (the damaged file is kept)')
  return null
}

/** Writes the whole file or nothing: a temporary file is written and synced, then swapped in, so a crash never leaves half a database. */
function writeAtomic(file: string, data: Buffer): void {
  const tmp = file + '.tmp'
  const fd = fs.openSync(tmp, 'w')
  try { fs.writeSync(fd, data, 0, data.length, 0); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  try { fs.renameSync(tmp, file) }
  catch { fs.copyFileSync(tmp, file); fs.rmSync(tmp, { force: true }) }   // Windows can refuse the swap while a scanner holds the file
}

// ─────────────────────────────────────────────
// INIT — async because WASM needs to load
// ─────────────────────────────────────────────

export async function initDb(): Promise<void> {
  const initSqlJs = require('sql.js')

  // Locate the wasm binary bundled with sql.js
  const sqlJsDir = path.dirname(require.resolve('sql.js'))
  const wasmBinary = fs.readFileSync(path.join(sqlJsDir, 'sql-wasm.wasm'))

  const SQL = await initSqlJs({ wasmBinary })

  const userData = app.getPath('userData')
  fs.mkdirSync(userData, { recursive: true })
  dbPath = path.join(userData, 'dericbi.db')

  _db = openExisting(SQL)
  if (!_db) { _db = new SQL.Database(); console.log('[DB] Created:', dbPath) }

  // Set pragmas
  _db.run('PRAGMA journal_mode=WAL;')
  _db.run('PRAGMA foreign_keys=ON;')

  // Create all tables
  _db.run(CREATE_TABLES)

  // Run migrations
  runMigrations()

  // Save initial state to disk
  _flush()
  console.log('[DB] Ready. Schema v' + SCHEMA_VERSION)
}

// ─────────────────────────────────────────────
// FLUSH to disk (debounced)
// ─────────────────────────────────────────────

function _flush(immediate = false): void {
  if (!_db || !dbPath) return
  const doSave = () => {
    saveTimer = null
    if (!_db) return
    try {
      const data: Uint8Array = _db.export()
      _db.run('PRAGMA foreign_keys=ON;')   // export() resets connection settings in some sql.js builds: without this, cascades stop after the first save
      // keep the previous good file as a rolling copy, refreshed at most every few minutes
      if (Date.now() - lastBackupAt > BACKUP_EVERY_MS && fs.existsSync(dbPath)) {
        try { fs.copyFileSync(dbPath, dbPath + '.bak'); lastBackupAt = Date.now() } catch (e) { console.error('[DB] Backup copy error:', e) }
      }
      writeAtomic(dbPath, Buffer.from(data))
    } catch (e) { console.error('[DB] Save error:', e) }
  }
  if (immediate) {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
    doSave()
  } else if (!saveTimer) {
    // an already-waiting save is kept (not pushed back), so constant writing can never starve the save
    saveTimer = setTimeout(doSave, SAVE_DELAY_MS)
  }
}

// ─────────────────────────────────────────────
// DATASETS PATH — always the writable userData folder
// ─────────────────────────────────────────────
// Dataset CSVs are generated at runtime (never bundled in the installer —
// package.json's extraResources deliberately excludes content/datasets).
// They must live in userData, the same guaranteed-writable location the
// database itself uses — NOT in process.resourcesPath, which sits inside
// the installed app directory: often not writable without admin rights,
// and wiped/replaced on every auto-update regardless. Using userData here
// matches how the database already correctly handles exactly this problem.
export function getDatasetsPath(): string {
  const dir = path.join(app.getPath('userData'), 'datasets')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

// ─────────────────────────────────────────────
// PUBLIC API — mirrors better-sqlite3 interface
// ─────────────────────────────────────────────

export function getDb() {
  if (!_db) throw new Error('DB not initialized')
  return {
    prepare: (sql: string) => new Stmt(sql),
    exec: (sql: string) => { _db.run(sql); _flush() },
    pragma: (_s: string) => null,
    transaction: (fn: () => void) => () => {
      _db.run('BEGIN')
      try { fn(); _db.run('COMMIT'); _flush() }
      catch (e) { _db.run('ROLLBACK'); throw e }
    },
    backup: (dest: string) => {
      _flush(true)
      if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, dest)
    },
    close: () => { _flush(true); _db.close(); _db = null },
  }
}

class Stmt {
  private sql: string
  constructor(sql: string) { this.sql = sql }

  run(...args: any[]): { changes: number; lastInsertRowid: number } {
    const params = flatten(args).map(norm)
    _db.run(this.sql, params)
    _flush()
    const c = queryRows(_db, 'SELECT changes()')[0]?.values[0]?.[0] ?? 0
    const r = queryRows(_db, 'SELECT last_insert_rowid()')[0]?.values[0]?.[0] ?? 0
    return { changes: c as number, lastInsertRowid: r as number }
  }

  get(...args: any[]): Record<string, any> | undefined {
    const params = flatten(args).map(norm)
    const res = queryRows(_db, this.sql, params)
    if (!res?.length || !res[0].values?.length) return undefined
    const { columns, values } = res[0]
    return toObj(columns, values[0])
  }

  all(...args: any[]): Record<string, any>[] {
    const params = flatten(args).map(norm)
    const res = queryRows(_db, this.sql, params)
    if (!res?.length) return []
    const { columns, values } = res[0]
    return values.map((row: any[]) => toObj(columns, row))
  }
}

function flatten(args: any[]): any[] {
  if (args.length === 1 && Array.isArray(args[0])) return args[0]
  return args
}
function norm(v: any): any {
  if (v === undefined) return null
  if (v === true) return 1
  if (v === false) return 0
  return v
}
function toObj(cols: string[], vals: any[]): Record<string, any> {
  const o: Record<string, any> = {}
  cols.forEach((c, i) => { o[c] = vals[i] })
  return o
}

// ─────────────────────────────────────────────
// MIGRATIONS
// ─────────────────────────────────────────────

function runMigrations(): void {
  let cur = 0
  try {
    const r = queryRows(_db, 'SELECT MAX(version) as v FROM schema_migrations')
    cur = r[0]?.values[0]?.[0] ?? 0
  } catch { cur = 0 }

  if (cur >= SCHEMA_VERSION) {
    console.log('[DB] Schema current (v' + cur + ')')
    return
  }

  // v1 — initial
  if (cur < 1) {
    _db.run('BEGIN')
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (1, 'Initial schema')")
    _db.run('COMMIT')
  }

  // v2 — add quiz column to lessons (existing installs created the table
  // before this column existed; CREATE TABLE IF NOT EXISTS won't add it
  // retroactively, so it needs an explicit ALTER TABLE here)
  if (cur < 2) {
    _db.run('BEGIN')
    try {
      _db.run("ALTER TABLE lessons ADD COLUMN quiz TEXT NOT NULL DEFAULT '[]'")
    } catch (e: any) {
      // Column already exists (e.g. a fresh install that got it from
      // CREATE_TABLES directly) — safe to ignore.
      if (!String(e.message).includes('duplicate column')) throw e
    }
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (2, 'Add quiz column to lessons')")
    _db.run('COMMIT')
  }

  // v3 — add is_admin column to users, and auto-promote the earliest
  // registered user to admin (on a personal desktop install, whoever
  // registered first is virtually always the app's owner)
  if (cur < 3) {
    _db.run('BEGIN')
    try {
      _db.run("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0")
    } catch (e: any) {
      if (!String(e.message).includes('duplicate column')) throw e
    }
    try {
      const r = queryRows(_db, "SELECT id FROM users ORDER BY created_at ASC LIMIT 1")
      const firstUserId = r[0]?.values[0]?.[0]
      if (firstUserId) {
        _db.run("UPDATE users SET is_admin = 1 WHERE id = ?", [firstUserId])
      }
    } catch { /* no users yet — nothing to promote */ }
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (3, 'Add is_admin column, promote first user')")
    _db.run('COMMIT')
  }

  // v4 — quiz results table (created by CREATE_TABLES) and the mastery flag on lessons. Every lesson that
  // exists today keeps 0, so no existing lesson changes how it completes.
  if (cur < 4) {
    _db.run('BEGIN')
    try {
      _db.run("ALTER TABLE lessons ADD COLUMN mastery_required INTEGER NOT NULL DEFAULT 0")
    } catch (e: any) {
      if (!String(e.message).includes('duplicate column')) throw e
    }
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (4, 'Add quiz_results and lessons.mastery_required')")
    _db.run('COMMIT')
  }

  // v5 — placement_results (created by CREATE_TABLES). Nothing to alter; the version records that it exists.
  if (cur < 5) {
    _db.run('BEGIN')
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (5, 'Add placement_results')")
    _db.run('COMMIT')
  }

  // v6 — review_items (created by CREATE_TABLES). Nothing to alter; the version records that it exists.
  if (cur < 6) {
    _db.run('BEGIN')
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (6, 'Add review_items')")
    _db.run('COMMIT')
  }

  // v7 — explain_results (created by CREATE_TABLES). Nothing to alter; the version records that it exists.
  if (cur < 7) {
    _db.run('BEGIN')
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (7, 'Add explain_results')")
    _db.run('COMMIT')
  }

  // v8 — field_tasks (created by CREATE_TABLES). Nothing to alter; the version records that it exists.
  if (cur < 8) {
    _db.run('BEGIN')
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (8, 'Add field_tasks')")
    _db.run('COMMIT')
  }

  // v9 — path_gates and path_state (created by CREATE_TABLES). Nothing to alter; the version records that they exist.
  if (cur < 9) {
    _db.run('BEGIN')
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (9, 'Add path_gates and path_state')")
    _db.run('COMMIT')
  }

  // v10 — jump_passes and provisional (created by CREATE_TABLES). Nothing to alter; the version records that they exist.
  if (cur < 10) {
    _db.run('BEGIN')
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (10, 'Add jump_passes and provisional')")
    _db.run('COMMIT')
  }

  // v11 — lesson_notes (created by CREATE_TABLES). Nothing to alter; the version records that it exists.
  if (cur < 11) {
    _db.run('BEGIN')
    _db.run("INSERT INTO schema_migrations (version, description) VALUES (11, 'Add lesson_notes')")
    _db.run('COMMIT')
  }
}

// ─────────────────────────────────────────────
// BACKUP & CLOSE
// ─────────────────────────────────────────────

export function backupDb(): string {
  const backupDir = path.join(app.getPath('userData'), 'backups')
  fs.mkdirSync(backupDir, { recursive: true })
  const ts = new Date().toISOString().replace(/[:.]/g, '-')
  const dest = path.join(backupDir, 'dericbi-backup-' + ts + '.db')
  _flush(true)
  if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, dest)
  const files = fs.readdirSync(backupDir).filter(f => f.endsWith('.db')).sort().reverse()
  files.slice(5).forEach(f => fs.unlinkSync(path.join(backupDir, f)))
  return dest
}

export function closeDb(): void {
  if (_db) { _flush(true); _db.close(); _db = null; console.log('[DB] Closed') }
}
