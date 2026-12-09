/**
 * Reads the rows of ONE statement. This is used instead of sql.js's db.exec(): in sql.js 1.14 every exec() call leaves a few bytes on the
 * WebAssembly stack, so a program that runs hundreds of thousands of queries (this app's main process runs for days) eventually fails with
 * "memory access out of bounds" and the whole module is unusable until restart. prepare / step / free does not leak, and it gives the same
 * shape back: [{ columns, values }], or [] when the statement returned no rows. Multi-statement scripts keep using db.run / db.exec.
 */
export interface RowSet { columns: string[]; values: any[][] }
export interface SqlJsLike { prepare: (sql: string) => { bind: (p: any[]) => unknown; step: () => boolean; get: () => any[]; getColumnNames: () => string[]; free: () => unknown } }

export function queryRows(db: SqlJsLike, sql: string, params?: any[]): RowSet[] {
  const stmt = db.prepare(sql)
  try {
    if (params && params.length) stmt.bind(params)
    const values: any[][] = []
    while (stmt.step()) values.push(stmt.get())
    return values.length ? [{ columns: stmt.getColumnNames(), values }] : []
  } finally {
    stmt.free()
  }
}
