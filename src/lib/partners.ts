import { readAll, type PartnerCatalogue, type PartnerCourse } from './partners-core'

export type { PartnerCatalogue, PartnerCourse }

// Vite bundles the files that exist; with none, this is an empty object.
const bundled = import.meta.glob('../../content/partners/*.json', { eager: true }) as Record<string, unknown>
const catalogues = readAll(bundled)

export const partnerCatalogues = (): PartnerCatalogue[] => catalogues
export const partnerCoursesFor = (moduleId: string): PartnerCourse[] => catalogues.flatMap((c) => c.courses).filter((c) => c.fits.includes(moduleId))
