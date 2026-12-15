/**
 * Courses from partner products (today: Tujengane Digital Skills), read from content/partners/*.json.
 * The files are optional: with none, or with broken ones, nothing is shown and nothing fails. Nothing here talks to a partner's server,
 * and the two products never share a sign-in, a licence or a key; a course is only a link that opens in the learner's browser.
 */
export interface PartnerCourse { id: string; title: string; summary: string; url: string; fits: string[]; when: 'before' | 'alongside' | 'after'; partner: string }
export interface PartnerCatalogue { partner: string; about: string; home: string; courses: PartnerCourse[] }

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : null)

// A partner link must be a plain https address on the partner's own site, so a damaged or edited file can never send the learner elsewhere.
function sameSite(url: string, home: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === new URL(home).hostname } catch { return false }
}

export function readCatalogue(raw: unknown): PartnerCatalogue | null {
  const r = raw as any
  const partner = text(r?.partner, 80); const about = text(r?.about, 400); const home = text(r?.home, 200)
  if (!partner || !about || !home || !sameSite(home, home) || !Array.isArray(r?.courses)) return null
  const seen = new Set<string>()
  const courses: PartnerCourse[] = []
  for (const c of r.courses) {
    const id = text(c?.id, 60); const title = text(c?.title, 80); const summary = text(c?.summary, 320); const url = text(c?.url, 300)
    const when = c?.when === 'before' || c?.when === 'alongside' || c?.when === 'after' ? c.when : null
    const fits = Array.isArray(c?.fits) ? c.fits.filter((f: unknown) => typeof f === 'string') : []
    if (!id || !title || !summary || !url || !when || seen.has(id) || !sameSite(url, home)) continue
    seen.add(id)
    courses.push({ id, title, summary, url, fits, when, partner })
  }
  return courses.length ? { partner, about, home, courses } : null
}

export function readAll(files: Record<string, unknown>): PartnerCatalogue[] {
  return Object.keys(files).sort().map((k) => readCatalogue((files[k] as any)?.default ?? files[k])).filter((c): c is PartnerCatalogue => c !== null)
}
