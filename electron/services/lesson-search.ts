import { getDb } from '../db/database'
import { pathLocked } from './path'

export interface SearchHit { id: string; module: string; title: string; description: string; level: string; user_status: string; snippet: string; score: number }

const MAX_TERMS = 6
const MAX_HITS = 40
const SNIPPET = 140

/** The words of a query: lower-case, two letters or more, no repeats, at most MAX_TERMS. */
export function termsOf(query: unknown): string[] {
  if (typeof query !== 'string') return []
  const out: string[] = []
  for (const t of query.toLowerCase().split(/[^\p{L}\p{N}+#.]+/u)) {
    const w = t.replace(/^[.]+|[.]+$/g, '')
    if (w.length >= 2 && !out.includes(w)) out.push(w)
    if (out.length === MAX_TERMS) break
  }
  return out
}

/** A short piece of the lesson text around the first place a term appears, with the markdown symbols removed. */
export function snippetOf(text: string, terms: string[]): string {
  const plain = text.replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>|]/g, ' ').replace(/\s+/g, ' ').trim()
  const lower = plain.toLowerCase()
  const at = terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0]
  if (at === undefined) return plain.slice(0, SNIPPET)
  const from = Math.max(0, at - 40)
  return (from > 0 ? '…' : '') + plain.slice(from, from + SNIPPET) + (from + SNIPPET < plain.length ? '…' : '')
}

/** A lesson scores for each term: a title match counts most, then the description, then the lesson text. Every term must appear somewhere. */
export function scoreOf(row: { title: string; description: string; theory_md: string }, terms: string[]): number {
  const t = row.title.toLowerCase(), d = row.description.toLowerCase(), b = row.theory_md.toLowerCase()
  let score = 0
  for (const w of terms) {
    const inT = t.includes(w), inD = d.includes(w), inB = b.includes(w)
    if (!inT && !inD && !inB) return 0
    score += (inT ? 10 : 0) + (inD ? 4 : 0) + (inB ? 1 : 0)
  }
  return score
}

/** Searches every lesson's title, description and text. Read-only: it changes nothing. */
export function searchLessons(userId: string, query: unknown): SearchHit[] {
  const terms = termsOf(query)
  if (!terms.length) return []
  const db = getDb()
  const rows = db.prepare(`
    SELECT l.id, l.module, l.title, l.description, l.level, l.theory_md, l.sort_order, COALESCE(lp.status, 'locked') AS user_status
    FROM lessons l LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.user_id = ?
  `).all(userId) as Array<{ id: string; module: string; title: string; description: string; level: string; theory_md: string; sort_order: number; user_status: string }>
  const held = pathLocked(userId)
  return rows
    .map((r) => ({ r, score: scoreOf(r, terms) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.r.module.localeCompare(b.r.module) || a.r.sort_order - b.r.sort_order)
    .slice(0, MAX_HITS)
    .map(({ r, score }) => ({
      id: r.id, module: r.module, title: r.title, description: r.description, level: r.level,
      user_status: held.has(r.id) ? 'locked' : r.user_status,
      snippet: snippetOf(r.theory_md || r.description, terms), score,
    }))
}
