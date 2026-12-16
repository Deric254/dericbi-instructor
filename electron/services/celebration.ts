/**
 * Course-completion celebration: decides, for ONE lesson just finished, whether the learner has now finished a whole course
 * for the first time. It answers yes at most once per learner and course, ever:
 *  - only a lesson that was not already complete can trigger it (repeating a lesson never does);
 *  - the "already celebrated" mark is claimed atomically, so two quick calls cannot both win.
 */
import { getDb } from '../db/database'

export interface CourseDone { module: string; lessons: number }

const markKey = (userId: string, module: string): string => `celebrated_${userId}_${module}`

export function courseCompleted(userId: string, lessonId: string, wasComplete: boolean): CourseDone | null {
  if (wasComplete) return null
  const db = getDb()
  const lesson = db.prepare('SELECT module FROM lessons WHERE id = ?').get(lessonId) as { module?: string } | undefined
  if (!lesson?.module) return null
  const row = db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN EXISTS (SELECT 1 FROM lesson_progress lp WHERE lp.lesson_id = l.id AND lp.user_id = ? AND lp.status = 'complete') THEN 1 ELSE 0 END) AS done
    FROM lessons l WHERE l.module = ?
  `).get(userId, lesson.module) as { total: number; done: number | null } | undefined
  const total = Number(row?.total ?? 0)
  if (total === 0 || Number(row?.done ?? 0) < total) return null
  const claimed = db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, '1')").run(markKey(userId, lesson.module))
  return claimed.changes > 0 ? { module: lesson.module, lessons: total } : null
}
