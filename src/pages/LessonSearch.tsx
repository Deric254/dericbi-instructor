import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { useAuthStore, useUIStore } from '../store'
import { LABEL } from '../components/ui/LearningPlan'
import type { LessonHit, NavSection } from '../types'

const DELAY_MS = 250
const sectionOf = (module: string): NavSection => (module === 'simulation' ? 'simulations' : module as NavSection)

/** Finds a lesson by what is in it: words from its title, its summary or its text. Opening a result takes the learner to that lesson. */
export default function LessonSearch() {
  const { user } = useAuthStore()
  const { setActiveSection, setPendingLesson } = useUIStore()
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<LessonHit[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!user?.id || query.trim().length < 2) { setHits(null); setFailed(false); return }
    let live = true
    const t = setTimeout(() => {
      window.api.lessons.search(user.id, query)
        .then((r) => { if (live) { setHits(Array.isArray(r) ? r : []); setFailed(false) } })
        .catch(() => { if (live) { setHits([]); setFailed(true) } })
    }, DELAY_MS)
    return () => { live = false; clearTimeout(t) }
  }, [query, user?.id])

  const open = (h: LessonHit) => { setPendingLesson(h.id); setActiveSection(sectionOf(h.module)) }

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: 24 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 4 }}>Search lessons</h1>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>Type a word or two, such as window functions, Docker or churn. Every lesson is searched.</p>
      <div style={{ position: 'relative', maxWidth: 640, marginBottom: 16 }}>
        <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--text-muted)' }} />
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all lessons"
          aria-label="Search all lessons" maxLength={100}
          style={{ width: '100%', padding: '10px 12px 10px 34px', fontSize: 14, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)' }} />
      </div>
      {failed && <p role="alert" style={{ fontSize: 13, color: 'var(--error)' }}>The search could not run. Try again in a moment.</p>}
      {hits && !failed && hits.length === 0 && <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No lesson matches. Try fewer or different words.</p>}
      {hits && hits.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 760 }}>
          {hits.map((h) => (
            <button key={h.id} onClick={() => open(h)} className="card"
              style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4, color: 'inherit' }}>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>{h.title}</strong>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{LABEL[h.module] ?? h.module} · {h.level}{h.user_status === 'complete' ? ' · done' : h.user_status === 'locked' ? ' · locked' : ''}</span>
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{h.snippet}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
