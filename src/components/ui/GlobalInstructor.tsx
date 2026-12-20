import type { ReactNode } from 'react'
import { AsideSplit } from './SplitPane'
import { useUIStore } from '../../store'
import InstructorPanel from './InstructorPanel'
import type { InstructorContext } from '../../hooks/useInstructor'
import type { NavSection } from '../../types'

/**
 * Pages that already embed their own exercise/lesson-specific InstructorPanel
 * docked in the layout (with rich context: the exact exercise, the user's
 * code, etc). The floating instructor stays out of the way there so a user
 * never sees two separate AI Instructor conversations at once.
 *
 * Every other page — which had no instructor access at all before — gets
 * this floating one via the "AI Instructor" button in the titlebar, so
 * there's always exactly one way to reach it, on every single page.
 */
export const SECTIONS_WITH_OWN_INSTRUCTOR = new Set<NavSection>([
  'sql', 'powerbi', 'statistics', 'business', 'dataeng', 'bizsolver', 'foundations', 'founder', 'aiml', 'techfirst', 'simulations', 'projects', 'settings',
])

// A little contextual flavor per section, so "general" advice still feels
// like it knows roughly where the user is, without needing per-page wiring.
const SECTION_CONTEXT: Partial<Record<NavSection, InstructorContext>> = {
  excel:      { type: 'lesson', lesson: 'Excel' },
  python:     { type: 'lesson', lesson: 'Python' },
  playground: { type: 'playground' },
}

/**
 * Wraps the page area. The AI Instructor opened from the title bar is docked beside the page (never on top of it): the page
 * narrows and reflows, the learner can drag the divider to resize it, and the page itself is never remounted by opening it.
 */
export default function GlobalInstructor({ children }: { children: ReactNode }) {
  const { activeSection, instructorOpen, setInstructorOpen, work } = useUIStore()
  const showing = instructorOpen && !SECTIONS_WITH_OWN_INSTRUCTOR.has(activeSection)

  const base: InstructorContext = SECTION_CONTEXT[activeSection] ?? { type: 'general' }
  // What the learner is running right now (their code and the error it gave), so "I am stuck" is about their real attempt.
  const here = work && work.section === activeSection ? work : null
  const context: InstructorContext = here ? { ...base, ...here.context } : base

  return (
    <AsideSplit id="global-instructor" overlay open={showing} title="AI Instructor" asidePx={360} minMain={380} minAside={280}
      onClose={() => setInstructorOpen(false)}
      main={children}
      aside={showing ? <InstructorPanel context={context} stuck={here?.stuck} initialPrompt={here?.context.error ? here.prompt : undefined} /> : <div />} />
  )
}
