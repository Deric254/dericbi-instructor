import { getDb } from '../db/database'

/** A note is the learner's own text for one lesson. It is capped so a paste of a whole book cannot bloat the database or a backup. */
export const MAX_NOTE_CHARS = 20000

export interface Note { body: string; updated_at: string | null }

export function getNote(userId: string, lessonId: string): Note {
  const row = getDb().prepare('SELECT body, updated_at FROM lesson_notes WHERE user_id = ? AND lesson_id = ?').get(userId, lessonId) as Note | undefined
  return row ?? { body: '', updated_at: null }
}

/** Saves the note for an existing lesson. An empty note removes the row, so "cleared" and "never written" look the same. */
export function saveNote(userId: string, lessonId: string, body: unknown): { success: boolean; error?: string } {
  const db = getDb()
  if (typeof lessonId !== 'string' || !db.prepare('SELECT 1 FROM lessons WHERE id = ?').get(lessonId)) return { success: false, error: 'That lesson does not exist.' }
  if (typeof body !== 'string') return { success: false, error: 'A note is text.' }
  if (body.length > MAX_NOTE_CHARS) return { success: false, error: `A note can be up to ${MAX_NOTE_CHARS.toLocaleString('en')} characters.` }
  if (body.trim() === '') {
    db.prepare('DELETE FROM lesson_notes WHERE user_id = ? AND lesson_id = ?').run(userId, lessonId)
    return { success: true }
  }
  db.prepare(`INSERT INTO lesson_notes (user_id, lesson_id, body, updated_at) VALUES (?, ?, ?, datetime('now'))
              ON CONFLICT(user_id, lesson_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`).run(userId, lessonId, body)
  return { success: true }
}
