import { useEffect, useRef, useState } from 'react'
import { BookOpen, Download, X, MessageCircle, Mail } from 'lucide-react'
import { ABOUT, aboutMailLink, aboutWhatsappLink } from '../../lib/about'
import { GUIDE_SECTIONS, guideHtml } from '../../lib/guide'
import { reportApiError } from '../../lib/apiError'

type Tab = 'guide' | 'about'

function useVersion(): string | null {
  const [v, setV] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    window.api?.settings?.getVersion?.()
      .then((r: any) => { if (live) setV(r?.version ?? null) })
      .catch((err: any) => reportApiError('load app version', err))
    return () => { live = false }
  }, [])
  return v
}

/** Full-screen user guide and "About DericBI" page. Works signed out (no data is read). */
export function GuideModal({ open, onClose, initialTab = 'guide' }: { open: boolean; onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const version = useVersion()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { if (open) { setTab(initialTab); closeRef.current?.focus() } }, [open, initialTab])

  if (!open) return null

  function download() {
    const url = URL.createObjectURL(new Blob([guideHtml(version)], { type: 'text/html;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'DericBI-Instructor-user-guide.html'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const tabBtn = (id: Tab, label: string) => (
    <button key={id} role="tab" aria-selected={tab === id} className={`btn btn-sm ${tab === id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(id)}>{label}</button>
  )

  return (
    <div role="dialog" aria-modal="true" aria-label="User guide" data-testid="guide-modal"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--bg-base)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: '1px solid var(--border)' }}>
        <BookOpen size={16} style={{ color: 'var(--accent)' }} />
        <strong style={{ fontSize: 14 }}>DericBI Instructor</strong>
        <div role="tablist" style={{ display: 'flex', gap: 6, marginLeft: 12 }}>
          {tabBtn('guide', 'User guide')}{tabBtn('about', 'About DericBI')}
        </div>
        <div style={{ flex: 1 }} />
        <button className="btn btn-secondary btn-sm" onClick={download}><Download size={13} /> Download guide</button>
        <button ref={closeRef} className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X size={14} /></button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '28px 24px 60px', lineHeight: 1.7 }}>
          {tab === 'guide' ? (
            <>
              <h1 style={{ marginBottom: 4 }}>User guide</h1>
              <p style={{ color: 'var(--text-muted)', fontSize: 12, marginBottom: 20 }}>{version ? `Version ${version}` : ''}</p>
              <ol style={{ fontSize: 13, columns: 2, marginBottom: 24 }}>
                {GUIDE_SECTIONS.map(s => <li key={s.id}><a style={{ color: 'var(--accent)' }} href={`#g-${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`g-${s.id}`)?.scrollIntoView({ behavior: 'smooth' }) }}>{s.title}</a></li>)}
              </ol>
              {GUIDE_SECTIONS.map(s => (
                <section key={s.id} id={`g-${s.id}`} style={{ marginBottom: 26 }}>
                  <h2 style={{ fontSize: 18, marginBottom: 8 }}>{s.title}</h2>
                  {s.body.map((p, i) => <p key={i} style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 8 }}>{p}</p>)}
                  {s.steps && <ol style={{ fontSize: 13.5, color: 'var(--text-secondary)', paddingLeft: 20 }}>{s.steps.map((t, i) => <li key={i}>{t}</li>)}</ol>}
                </section>
              ))}
            </>
          ) : (
            <>
              <h1 style={{ marginBottom: 2 }}>{ABOUT.name}</h1>
              <p style={{ color: 'var(--accent)', fontSize: 13, marginBottom: 14 }}>{ABOUT.role}</p>
              <p style={{ fontSize: 15, marginBottom: 10 }}>{ABOUT.tagline}</p>
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 20 }}>{ABOUT.story}</p>
              <h2 style={{ fontSize: 16, marginBottom: 8 }}>What DericBI does</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))', gap: 10, marginBottom: 22 }}>
                {ABOUT.offers.map(o => (
                  <div key={o.title} className="card" style={{ padding: 14 }}>
                    <strong style={{ fontSize: 13 }}>{o.title}</strong>
                    <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>{o.text}</p>
                  </div>
                ))}
              </div>
              <p style={{ fontSize: 13, marginBottom: 6 }}><strong>Who we serve:</strong> {ABOUT.serves.join(', ')} in {ABOUT.region}.</p>
              <p style={{ fontSize: 13, marginBottom: 20 }}><strong>Skills behind the work:</strong> {ABOUT.background.join(', ')}.</p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <a className="btn btn-primary btn-sm" style={{ textDecoration: 'none' }} href={aboutWhatsappLink()} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> WhatsApp +{ABOUT.whatsapp}</a>
                <a className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }} href={aboutMailLink()} target="_blank" rel="noopener noreferrer"><Mail size={14} /> {ABOUT.email}</a>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** Small link row for the sign-in, register and activation screens. */
export function GuideLinks() {
  const [open, setOpen] = useState<Tab | null>(null)
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 18, marginTop: 16, fontSize: 12 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen('guide')}><BookOpen size={13} /> User guide</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen('about')}>About DericBI</button>
      </div>
      <GuideModal open={open !== null} initialTab={open ?? 'guide'} onClose={() => setOpen(null)} />
    </>
  )
}
