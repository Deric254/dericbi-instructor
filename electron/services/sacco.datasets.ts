import path from 'path'
import fs from 'fs'
import { prng, type CompanyDataset, type Company } from './company-kit'

// Practice data for the messy-data lessons: "Ushirika Wakulima SACCO", a farmers' savings and credit society, one year (2025).
// Everything here is invented and generated from a fixed seed: no real member, ID number or loan exists in it, and every student sees
// identical numbers. The ways a SACCO's books go wrong are planted on purpose, in known numbers of rows: members registered twice with the
// ID number typed with spaces or dots, monthly contributions posted twice or reversed, months with no contribution, loans larger than the
// rules allow against savings, loans to members who left, loans whose member is not in the register, guarantors who guarantee their own
// loan, repayments that arrive after a loan was written off, and members who have paid back more than they borrowed.

export const SACCO_VERSION = 1
const MARKER = '.sacco-version'

export const SACCO_DATASETS: CompanyDataset[] = [
  { id: 'ds-sacco-members', name: 'SACCO Members', description: 'The member register of Ushirika Wakulima SACCO (invented people), including members registered twice', file: 'sacco_members.csv', table: 'sacco_members', rows: 232,
    cols: ['member_id', 'full_name', 'id_number', 'joined_on', 'branch', 'status'] },
  { id: 'ds-sacco-contributions', name: 'SACCO Contributions', description: 'Monthly savings contributions by member in 2025', file: 'sacco_contributions.csv', table: 'sacco_contributions', rows: 2408,
    cols: ['contribution_id', 'member_id', 'month', 'amount'] },
  { id: 'ds-sacco-loans', name: 'SACCO Loans', description: 'Loans issued in 2025 with product, principal, rate, term, status and, for written-off loans, the date of the write-off', file: 'sacco_loans.csv', table: 'sacco_loans', rows: 150,
    cols: ['loan_id', 'member_id', 'product', 'principal', 'interest_rate_pct', 'issued_on', 'term_months', 'status', 'written_off_on'] },
  { id: 'ds-sacco-repayments', name: 'SACCO Repayments', description: 'Money paid back against loans', file: 'sacco_repayments.csv', table: 'sacco_repayments', rows: 520,
    cols: ['repayment_id', 'loan_id', 'paid_on', 'amount'] },
  { id: 'ds-sacco-guarantors', name: 'SACCO Guarantors', description: 'Which member guarantees which loan', file: 'sacco_guarantors.csv', table: 'sacco_guarantors', rows: 300,
    cols: ['loan_id', 'guarantor_id'] },
]

const FIRST = ['Samuel', 'Esther', 'Joseph', 'Grace', 'Peter', 'Mary', 'Daniel', 'Lucy', 'John', 'Agnes', 'Isaac', 'Rose', 'Paul', 'Faith', 'James', 'Hannah', 'David', 'Ruth', 'Simon', 'Lilian']
const LAST = ['Mwangi', 'Wambugu', 'Kiplagat', 'Anyango', 'Ndirangu', 'Chelimo', 'Otieno', 'Karimi', 'Kipchoge', 'Wangari', 'Muriuki', 'Cherono', 'Njoroge', 'Achola', 'Mutiso', 'Jeptoo', 'Gathoni', 'Odera', 'Koech', 'Nduta']
const BRANCHES = ['Nyeri', 'Nakuru', 'Eldoret']
const PRODUCTS: [string, number, number][] = [['Development loan', 12, 24], ['Emergency loan', 14, 6], ['School fees loan', 12, 12], ['Asset loan', 13, 36]]
const monthKey = (m: number) => `2025-${String(m).padStart(2, '0')}`

function build() {
  const r = prng(20250917)
  const int = (lo: number, hi: number) => Math.floor(r() * (hi - lo + 1)) + lo
  const pick = <T,>(a: T[]): T => a[Math.floor(r() * a.length)]
  const q = (s: string) => `"${s}"`
  const row = (cells: (string | number | null)[]) => cells.map((c) => (c === null ? '' : String(c))).join(',')
  const idNo = (n: number) => `9000${String(n).padStart(4, '0')}`
  const day = (m: number, d: number) => `2025-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

  type M = { id: number; name: string; idn: string; joined: string; branch: string; status: string; save: number }
  const members: M[] = []
  const used = new Set<string>()
  while (members.length < 220) {
    const name = `${pick(FIRST)} ${pick(LAST)}`
    if (used.has(name)) continue
    used.add(name)
    members.push({ id: members.length + 1, name, idn: idNo(members.length + 1), joined: `${int(2015, 2024)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`, branch: pick(BRANCHES), status: r() < 0.93 ? 'active' : 'left', save: pick([500, 1000, 1000, 2000, 3000]) })
  }
  const memberRows = members.map((m) => ({ ...m }))
  // 12 members were registered again with the ID number typed with spaces or dots
  for (let i = 0; i < 12; i++) {
    const s = members[i * 17 + 4]
    memberRows.push({ ...s, id: 220 + i + 1, idn: i % 2 === 0 ? s.idn.replace(/^(\d{4})(\d{4})$/, '$1 $2') : s.idn.replace(/^(\d{2})(\d{3})(\d{3})$/, '$1.$2.$3'), joined: `2025-0${(i % 9) + 1}-10`, status: 'active' })
  }
  const memberLines = ['member_id,full_name,id_number,joined_on,branch,status', ...memberRows.map((m) => row([m.id, q(m.name), q(m.idn), m.joined, m.branch, m.status]))]

  // ── contributions: one a month per active member, then the faults ──
  type C = { member: number; month: string; amount: number }
  const contrib: C[] = []
  for (const m of members) if (m.status === 'active') for (let k = 1; k <= 12; k++) { if (r() < 0.04) continue; contrib.push({ member: m.id, month: monthKey(k), amount: m.save }) } // a missed month now and then
  for (let i = 0; i < 18; i++) contrib.push({ ...contrib[i * 131 + 5] })                                      // posted twice
  for (let i = 0; i < 6; i++) contrib.push({ member: contrib[i * 97 + 9].member, month: contrib[i * 97 + 9].month, amount: -contrib[i * 97 + 9].amount }) // a reversal
  for (let i = 0; i < 5; i++) contrib.push({ member: 700 + i, month: monthKey(i + 2), amount: 1000 })           // a member who is not in the register
  const contribLines = ['contribution_id,member_id,month,amount', ...contrib.map((c, i) => row([i + 1, c.member, c.month, c.amount]))]

  // ── loans ──
  const saved = new Map<number, number>(); for (const c of contrib) saved.set(c.member, (saved.get(c.member) ?? 0) + c.amount)
  type L = { id: number; member: number; product: string; principal: number; rate: number; issued: string; term: number; status: string; off: string | null }
  const loans: L[] = []
  const eligible = members.filter((m) => m.status === 'active' && (saved.get(m.id) ?? 0) > 0)
  for (let i = 0; i < 150; i++) {
    const m = eligible[(i * 7) % eligible.length]
    const [product, rate, term] = pick(PRODUCTS)
    const limit = 3 * (saved.get(m.id) ?? 0)
    loans.push({ id: i + 1, member: m.id, product, principal: Math.max(5000, Math.round((limit * (0.2 + r() * 0.7)) / 1000) * 1000), rate, issued: day(int(1, 9), int(1, 28)), term, status: r() < 0.82 ? 'active' : 'repaid', off: null })
  }
  for (let i = 0; i < 9; i++) { const l = loans[i * 16 + 3]; l.principal = Math.round((3 * (saved.get(l.member) ?? 0) * 1.5) / 1000) * 1000 + 5000 } // more than three times savings
  for (let i = 0; i < 4; i++) { const l = loans[i * 31 + 8]; l.status = 'written_off'; l.issued = day(int(1, 3), int(1, 28)); l.off = '2025-07-31' } // written off at the end of July
  for (let i = 0; i < 6; i++) { const l = loans[i * 23 + 12]; const left = members.find((m) => m.status === 'left'); if (left) l.member = left.id }  // lent to a member who has left
  for (let i = 0; i < 3; i++) loans[i * 47 + 20].member = 800 + i                                       // a member who is not in the register
  const loanLines = ['loan_id,member_id,product,principal,interest_rate_pct,issued_on,term_months,status,written_off_on', ...loans.map((l) => row([l.id, l.member, q(l.product), l.principal, l.rate, l.issued, l.term, l.status, l.off]))]

  // ── repayments ──
  const rep: { loan: number; on: string; amount: number }[] = []
  for (const l of loans) {
    const m0 = parseInt(l.issued.slice(5, 7), 10)
    const n = l.status === 'written_off' ? Math.min(6 - m0, int(1, 2)) : l.status === 'repaid' ? Math.min(12 - m0, 6) : Math.min(12 - m0, int(1, 5))
    const instalment = Math.round((l.principal * (1 + (l.rate / 100) * (l.term / 12))) / l.term / 10) * 10
    for (let k = 1; k <= n; k++) rep.push({ loan: l.id, on: day(m0 + k, int(1, 28)), amount: instalment })
  }
  for (const l of loans.filter((x) => x.status === 'written_off')) rep.push({ loan: l.id, on: day(12, 5), amount: 2500 })                // a payment long after the write-off
  for (let i = 0; i < 4; i++) { const l = loans[i * 37 + 15]; rep.push({ loan: l.id, on: day(12, 20), amount: l.principal * 2 }) }          // paid back far more than borrowed
  const repLines = ['repayment_id,loan_id,paid_on,amount', ...rep.map((p, i) => row([i + 1, p.loan, p.on, p.amount]))]

  // ── guarantors: two per loan, and five loans guaranteed by their own borrower ──
  const guar: { loan: number; g: number }[] = []
  for (const l of loans) { let g1 = eligible[(l.id * 3) % eligible.length].id; let g2 = eligible[(l.id * 5 + 1) % eligible.length].id; if (g1 === l.member) g1 = eligible[(l.id * 3 + 1) % eligible.length].id; if (g2 === l.member || g2 === g1) g2 = eligible[(l.id * 5 + 2) % eligible.length].id; guar.push({ loan: l.id, g: g1 }, { loan: l.id, g: g2 }) }
  for (let i = 0; i < 5; i++) { const l = loans[i * 29 + 10]; guar[loans.indexOf(l) * 2].g = l.member }
  const guarLines = ['loan_id,guarantor_id', ...guar.map((x) => row([x.loan, x.g]))]
  return { memberLines, contribLines, loanLines, repLines, guarLines }
}

export function generateSaccoDatasets(dir: string): void {
  let have = 0
  try { have = parseInt(fs.readFileSync(path.join(dir, MARKER), 'utf-8'), 10) || 0 } catch { /* first run */ }
  if (have >= SACCO_VERSION && SACCO_DATASETS.every((d) => fs.existsSync(path.join(dir, d.file)))) return
  const t = build()
  const files: [string, string[]][] = [['sacco_members.csv', t.memberLines], ['sacco_contributions.csv', t.contribLines], ['sacco_loans.csv', t.loanLines], ['sacco_repayments.csv', t.repLines], ['sacco_guarantors.csv', t.guarLines]]
  for (const [f, lines] of files) fs.writeFileSync(path.join(dir, f), lines.join('\n'))
  fs.writeFileSync(path.join(dir, MARKER), String(SACCO_VERSION))
}

export const SACCO: Company = {
  id: 'sacco', domain: 'sacco', name: 'Ushirika Wakulima SACCO', blurb: 'A farmers\' savings and credit society whose books went wrong in the usual ways. Invented people, fixed numbers.',
  datasets: SACCO_DATASETS, generate: generateSaccoDatasets, exercisePrefixes: ['ex_bp-sacco-'],
}
