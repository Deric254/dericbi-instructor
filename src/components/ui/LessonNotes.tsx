import { useEffect, useRef, useState } from 'react'
import { NotebookPen } from 'lucide-react'
import { useAuthStore } from '../../store'

const SAVE_AFTER_MS = 800

/** The learner's own notes for one lesson. They are saved as they type and come back the next time the lesson is opened. */
export default function LessonNotes({ lessonId }: { lessonId: string }) {
  const { user } = useAuthStore()
  const [text, setText] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [loaded, setLoaded] = useState(false)
  const pending = useRef<{ lessonId: string; text: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const userId = user?.id

  const flush = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    const p = pending.current
    if (!p || !userId) return
    pending.current = null
    setState('saving')
    try {
      const r = await window.api.notes.save(userId, p.lessonId, p.text)
      setState(r?.success ? 'saved' : 'error')
    } catch { setState('error') }
  }

  // A note is loaded when the lesson changes; the previous lesson's unsaved text is saved first.
  useEffect(() => {
    let live = true
    setLoaded(false); setText(''); setState('idle')
    if (userId && lessonId) {
      window.api.notes.get(userId, lessonId).then((n) => { if (live) { setText(n?.body ?? ''); setLoaded(true) } }).catch(() => { if (live) setLoaded(true) })
    }
    return () => { live = false; void flush() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId, userId])

  const change = (value: string) => {
    setText(value)
    pending.current = { lessonId, text: value }
    setState('idle')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush() }, SAVE_AFTER_MS)
  }

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <NotebookPen size={14} style={{ color: 'var(--text-secondary)' }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>My notes</span>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: state === 'error' ? 'var(--error)' : 'var(--text-muted)' }} aria-live="polite">
          {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Could not save this note' : ''}
        </span>
      </div>
      <textarea
        value={text}
        onChange={(e) => change(e.target.value)}
        disabled={!loaded}
        maxLength={20000}
        rows={4}
        placeholder="What I learned, and where I will use it in my own work…"
        aria-label="My notes for this lesson"
        style={{ width: '100%', resize: 'vertical', fontSize: 13, lineHeight: 1.5, padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', fontFamily: 'inherit' }}
      />
    </div>
  )
}
