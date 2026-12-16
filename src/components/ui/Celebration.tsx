import { useEffect, useMemo, useRef, useState } from 'react'
import { PartyPopper, X } from 'lucide-react'
import { NAV_ITEMS } from '../layout/Sidebar'

/** How long the celebration stays on screen. */
export const CELEBRATION_MS = 5000
const COLOURS = ['#f94144', '#f3722c', '#f9c74f', '#90be6d', '#43aa8b', '#4d908e', '#577590', '#e76fff', '#ffd166']
const FLOWERS = ['🌸', '🌼', '🌺', '🌷', '🌻', '💐']

const rand = (a: number, b: number) => a + Math.random() * (b - a)

/**
 * The "you finished a whole course" moment: confetti, balloons and flowers for a few seconds. It is announced once per course
 * by the main process, never blocks clicks (the app stays usable underneath), can be closed at once, and shows only a calm
 * message when the system asks for reduced motion.
 */
export default function Celebration() {
  const [queue, setQueue] = useState<{ module: string; lessons: number }[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const current = queue[0] ?? null

  useEffect(() => {
    const off = window.api?.lessons?.onCourseComplete?.((c) => setQueue((q) => [...q, c]))
    return () => { try { off?.() } catch { /* nothing to stop */ } }
  }, [])

  const close = () => setQueue((q) => q.slice(1))

  useEffect(() => {
    if (!current) return
    timer.current = setTimeout(close, CELEBRATION_MS)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', esc)
    return () => { if (timer.current) clearTimeout(timer.current); window.removeEventListener('keydown', esc) }
  }, [current])

  const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const pieces = useMemo(() => {
    if (!current || reduced) return null
    return {
      confetti: Array.from({ length: 70 }, (_, i) => ({ id: i, left: rand(0, 100), delay: rand(0, 1.6), dur: rand(2.6, 4), size: rand(7, 13), colour: COLOURS[i % COLOURS.length], spin: rand(360, 900) })),
      balloons: Array.from({ length: 12 }, (_, i) => ({ id: i, left: 4 + i * 8 + rand(-2, 2), delay: rand(0, 1.2), dur: rand(3.4, 4.4), colour: COLOURS[(i * 2) % COLOURS.length] })),
      flowers: Array.from({ length: 16 }, (_, i) => ({ id: i, left: rand(2, 96), delay: rand(0, 2), dur: rand(3, 4.4), size: rand(20, 32), glyph: FLOWERS[i % FLOWERS.length], sway: rand(-60, 60) })),
    }
  }, [current, reduced])

  if (!current) return null
  const name = NAV_ITEMS.find((n) => n.id === current.module)?.label ?? current.module

  return (
    <div role="status" aria-live="polite" data-testid="celebration" style={{ position: 'fixed', inset: 0, zIndex: 9000, pointerEvents: 'none', overflow: 'hidden' }}>
      <style>{`
        @keyframes dbi-fall { 0% { transform: translate3d(0,-8vh,0) rotate(0); opacity: 1 } 100% { transform: translate3d(var(--sway,0px),108vh,0) rotate(var(--spin,540deg)); opacity: .95 } }
        @keyframes dbi-rise { 0% { transform: translate3d(0,0,0); opacity: 1 } 85% { opacity: 1 } 100% { transform: translate3d(var(--sway,0px),-125vh,0); opacity: 0 } }
        @keyframes dbi-pop { 0% { transform: scale(.6); opacity: 0 } 60% { transform: scale(1.06); opacity: 1 } 100% { transform: scale(1); opacity: 1 } }
      `}</style>
      {pieces && <>
        {pieces.confetti.map((c) => <span key={`c${c.id}`} style={{ position: 'absolute', top: 0, left: `${c.left}%`, width: c.size, height: c.size * 0.55, background: c.colour, borderRadius: 2, animation: `dbi-fall ${c.dur}s ${c.delay}s linear forwards`, ['--spin' as string]: `${c.spin}deg` }} />)}
        {pieces.flowers.map((f) => <span key={`f${f.id}`} style={{ position: 'absolute', top: 0, left: `${f.left}%`, fontSize: f.size, animation: `dbi-fall ${f.dur}s ${f.delay}s ease-in-out forwards`, ['--sway' as string]: `${f.sway}px`, ['--spin' as string]: '240deg' }}>{f.glyph}</span>)}
        {pieces.balloons.map((b) => (
          <span key={`b${b.id}`} style={{ position: 'absolute', bottom: -90, left: `${b.left}%`, animation: `dbi-rise ${b.dur}s ${b.delay}s ease-out forwards`, ['--sway' as string]: `${(b.id % 2 ? 1 : -1) * 24}px` }}>
            <span style={{ display: 'block', width: 42, height: 54, borderRadius: '50% 50% 48% 48%', background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,.7), ${b.colour} 55%)` }} />
            <span style={{ display: 'block', width: 2, height: 34, margin: '0 auto', background: 'rgba(120,120,120,.6)' }} />
          </span>
        ))}
      </>}
      <div style={{ position: 'absolute', top: '22%', left: '50%', transform: 'translateX(-50%)', pointerEvents: 'auto', textAlign: 'center', maxWidth: 'min(520px, 90vw)', padding: '22px 30px', borderRadius: 16, background: 'var(--bg-elevated)', border: '2px solid var(--accent)', boxShadow: '0 20px 60px rgba(0,0,0,.35)', animation: reduced ? undefined : 'dbi-pop .5s ease-out both' }}>
        <button onClick={close} aria-label="Close" title="Close" style={{ position: 'absolute', top: 8, right: 8, background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4, display: 'flex' }}><X size={16} /></button>
        <div style={{ color: 'var(--accent)', marginBottom: 6, display: 'flex', justifyContent: 'center' }}><PartyPopper size={34} /></div>
        <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>Hurray! 🎉</div>
        <div style={{ fontSize: 15, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.5 }}>
          You finished the whole <strong style={{ color: 'var(--text-primary)' }}>{name}</strong> course: all {current.lessons} lessons. Well done, that is real work.
        </div>
      </div>
    </div>
  )
}
