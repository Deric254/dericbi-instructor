import { ExternalLink } from 'lucide-react'
import { partnerCatalogues, partnerCoursesFor, type PartnerCourse } from '../../lib/partners'

const WHEN: Record<PartnerCourse['when'], string> = { before: 'A good first step', alongside: 'Goes well alongside', after: 'A good next step' }

function CourseLink({ c }: { c: PartnerCourse }) {
  return <a href={c.url} target="_blank" rel="noreferrer noopener" style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>{c.title} <ExternalLink size={10} style={{ verticalAlign: -1 }} /></a>
}

/** A slim line under an academy's header: the partner courses that fit this academy. Nothing shows when there are none. */
export function PartnerCoursesChip({ moduleId }: { moduleId: string }) {
  const found = partnerCoursesFor(moduleId)
  if (found.length === 0) return null
  return (
    <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '6px 0 0' }}>
      {found[0].partner} (separate courses, opens in your browser):{' '}
      {found.map((c, i) => <span key={c.id}>{i > 0 && ' · '}<CourseLink c={c} /></span>)}
    </p>
  )
}

/** The full list for the dashboard. Nothing shows when there are none. */
export default function PartnerCourses({ academyTitles }: { academyTitles: Record<string, string> }) {
  const catalogues = partnerCatalogues()
  if (catalogues.length === 0) return null
  return (
    <>
      {catalogues.map((cat) => (
        <section key={cat.partner} className="card" style={{ padding: 16, marginBottom: 20 }} aria-label={`Short courses from ${cat.partner}`}>
          <h3 style={{ fontSize: 15, marginBottom: 2 }}>Short courses from {cat.partner}</h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>{cat.about} They open in your browser.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
            {cat.courses.map((c) => (
              <div key={c.id} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 12 }}>
                <div style={{ fontSize: 13 }}><CourseLink c={c} /></div>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '4px 0' }}>{c.summary}</p>
                <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {WHEN[c.when]}{c.fits.length > 0 && <> with {c.fits.map((f) => academyTitles[f] ?? f).join(', ')}</>}
                </p>
              </div>
            ))}
          </div>
          <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 10 }}>These are separate products with their own access. Nothing from this app is shared with them.</p>
        </section>
      ))}
    </>
  )
}
