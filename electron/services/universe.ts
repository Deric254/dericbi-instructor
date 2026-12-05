import type { Company, CompanyDataset } from './company-kit'
import { SHOP_DATASETS, generateShopDatasets } from './shop.datasets'
import { CLINIC } from './clinic.datasets'
import { SACCO } from './sacco.datasets'

/**
 * The practice companies. A lesson's exercises run on the tables of the company that owns them, and the company is found from the exercise
 * id, so adding a company means adding one entry here: its files, how they are generated and which exercise ids belong to it. Nothing else
 * in the app names a company.
 */
export const SHOP: Company = {
  id: 'shop', domain: 'bizsolver', name: 'Mwangi Trading Co.', blurb: 'A trading business with groceries, hardware, pharmacy, agrovet and stationery across three branches.',
  datasets: SHOP_DATASETS, generate: generateShopDatasets,
  exercisePrefixes: ['ex_bp-', 'ex_fd-', 'ex_fo-', 'ex_ml-', 'ex_tf-'],
}

export const COMPANIES: Company[] = [SHOP, CLINIC, SACCO]

/** The company whose tables an exercise sandbox needs, or null for the general practice tables. The longest matching prefix wins. */
export function companyForSandbox(sandboxId: string): Company | null {
  let best: Company | null = null; let len = 0
  for (const c of COMPANIES) for (const p of c.exercisePrefixes) if (sandboxId.startsWith(p) && p.length > len) { best = c; len = p.length }
  return best
}

export const ALL_COMPANY_DATASETS: CompanyDataset[] = COMPANIES.flatMap((c) => c.datasets)
