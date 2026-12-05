import path from 'path'
import fs from 'fs'
import { prng, type CompanyDataset, type Company } from './company-kit'

// Practice data for the messy-data lessons: "Upendo Medical Clinic", a small clinic in Kisumu, one year of visits (2025).
// Everything here is invented and generated from a fixed seed: no real patient, name or phone number exists in it, and every student sees
// identical numbers. Each way real clinic records go wrong is planted on purpose, in a known number of rows, so a lesson can say exactly
// what an audit must find: patients registered twice with the name and phone typed differently, birth dates in two formats and in the
// impossible, visits for patients who do not exist, visits entered twice, a department spelled three ways, visits without a diagnosis,
// visits dated in the future, and insurance claims that do not match what the clinic charged.

export const CLINIC_VERSION = 1
const MARKER = '.clinic-version'

export const CLINIC_DATASETS: CompanyDataset[] = [
  { id: 'ds-clinic-patients', name: 'Clinic Patients', description: 'The patient register of Upendo Medical Clinic (invented people), including patients registered twice', file: 'clinic_patients.csv', table: 'clinic_patients', rows: 324,
    cols: ['patient_id', 'full_name', 'sex', 'birth_date', 'phone', 'registered_on'] },
  { id: 'ds-clinic-visits', name: 'Clinic Visits', description: 'One row per visit in 2025, with department, clinician, diagnosis code and the fee charged', file: 'clinic_visits.csv', table: 'clinic_visits', rows: 2222,
    cols: ['visit_id', 'patient_id', 'visit_date', 'department', 'clinician', 'diagnosis_code', 'fee'] },
  { id: 'ds-clinic-dispensing', name: 'Clinic Dispensing', description: 'Medicines given at each visit, with quantity and price', file: 'clinic_dispensing.csv', table: 'clinic_dispensing', rows: 1400,
    cols: ['dispense_id', 'visit_id', 'drug', 'qty', 'unit_price'] },
  { id: 'ds-clinic-claims', name: 'Clinic Insurance Claims', description: 'Claims sent to insurers for visits, with the amount claimed, the amount paid and the status', file: 'clinic_claims.csv', table: 'clinic_claims', rows: 760,
    cols: ['claim_id', 'visit_id', 'insurer', 'amount_claimed', 'amount_paid', 'status', 'submitted_on'] },
]

const FIRST = ['Achieng', 'Otieno', 'Wanjiru', 'Kamau', 'Akinyi', 'Odhiambo', 'Njeri', 'Mutua', 'Atieno', 'Kiprop', 'Wairimu', 'Ouma', 'Chebet', 'Mwangi', 'Adhiambo', 'Kariuki', 'Nyambura', 'Omondi', 'Jepkoech', 'Maina', 'Awino', 'Barasa', 'Naliaka', 'Onyango', 'Mumbi', 'Korir', 'Anyango', 'Wekesa', 'Wambui', 'Rotich']
const LAST = ['Ochieng', 'Mbugua', 'Wafula', 'Nyongo', 'Cheruiyot', 'Gitau', 'Owino', 'Simiyu', 'Kimani', 'Langat', 'Okello', 'Karanja', 'Juma', 'Mulwa', 'Opiyo', 'Kibet', 'Musyoka', 'Auma', 'Ndungu', 'Were']
const DEPARTMENTS = ['OPD', 'Maternity', 'Laboratory', 'Dental', 'Paediatrics']
const CLINICIANS: Record<string, string[]> = { OPD: ['Dr Ouma', 'Dr Kamau'], Maternity: ['Nurse Akinyi'], Laboratory: ['Mr Barasa'], Dental: ['Dr Chebet'], Paediatrics: ['Dr Wanjiru'] }
const DIAG = ['A09', 'B50', 'J06', 'J18', 'N39', 'O80', 'K02', 'E11', 'I10', 'Z00']
const DRUGS: [string, number][] = [['Paracetamol 500mg x20', 60], ['Amoxicillin 250mg x21', 180], ['ORS sachets x10', 90], ['Artemether-lumefantrine x24', 350], ['Metformin 500mg x60', 220], ['Amlodipine 5mg x30', 160], ['Ibuprofen 400mg x20', 80], ['Cough syrup 100ml', 140]]
const INSURERS = ['SHA', 'Madison', 'Jubilee', 'AAR']
const DAY = 86_400_000
const BASE = Date.UTC(2025, 0, 1)
const day = (n: number) => new Date(BASE + n * DAY).toISOString().slice(0, 10)

function build() {
  const r = prng(20250611)
  const int = (lo: number, hi: number) => Math.floor(r() * (hi - lo + 1)) + lo
  const pick = <T,>(a: T[]): T => a[Math.floor(r() * a.length)]
  const q = (s: string) => `"${s}"`
  const row = (cells: (string | number | null)[]) => cells.map((c) => (c === null ? '' : String(c))).join(',')
  const phone = (n: number) => `0700${String(n).padStart(6, '0')}`

  // ── patients: 300 distinct people ──
  type P = { id: number; name: string; sex: string; birth: string; phone: string; reg: string }
  const people: P[] = []
  const used = new Set<string>()
  while (people.length < 300) {
    const name = `${pick(FIRST)} ${pick(LAST)}`
    if (used.has(name)) continue
    used.add(name)
    const age = int(0, 80)
    const birth = new Date(Date.UTC(2025 - age, int(0, 11), int(1, 28))).toISOString().slice(0, 10)
    people.push({ id: people.length + 1, name, sex: r() < 0.55 ? 'F' : 'M', birth, phone: phone(1000 + people.length), reg: day(int(0, 120)) })
  }
  const patientRows = people.map((p) => ({ ...p }))
  // 24 people are registered a second time under a new number, with the name or the phone typed differently
  const dupOf: number[] = []
  for (let i = 0; i < 24; i++) {
    const src = people[i * 11 + 3]
    dupOf.push(src.id)
    const nameVariant = i % 3 === 0 ? src.name.toUpperCase() : i % 3 === 1 ? src.name.replace(' ', '  ') : src.name.split(' ').reverse().join(' ')
    const ph = i % 2 === 0 ? src.phone.replace(/^0700/, '0700 ').replace(/(\d{3})(\d{3})$/, '$1 $2') : '+254' + src.phone.slice(1)
    patientRows.push({ id: 300 + i + 1, name: nameVariant, sex: src.sex, birth: src.birth, phone: ph, reg: day(int(130, 300)) })
  }
  // birth dates: fifteen typed day/month/year, six placeholders and two in the future
  const slash = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
  for (let i = 0; i < 15; i++) patientRows[i * 17 + 5].birth = slash(patientRows[i * 17 + 5].birth)
  for (let i = 0; i < 6; i++) patientRows[i * 41 + 9].birth = '1900-01-01'
  patientRows[60].birth = '2031-04-02'; patientRows[160].birth = '2029-11-20'
  const patients = ['patient_id,full_name,sex,birth_date,phone,registered_on', ...patientRows.map((p) => row([p.id, q(p.name), p.sex, p.birth, q(p.phone), p.reg]))]

  // ── visits ──
  type V = { id: number; patient: number; date: string; dept: string; clin: string; diag: string; fee: number }
  const visits: V[] = []
  const fee: Record<string, number> = { OPD: 500, Maternity: 1500, Laboratory: 400, Dental: 800, Paediatrics: 600 }
  for (let i = 0; i < 2200; i++) {
    const dept = pick(DEPARTMENTS)
    visits.push({ id: i + 1, patient: int(1, 300), date: day(int(0, 364)), dept, clin: pick(CLINICIANS[dept]), diag: pick(DIAG), fee: fee[dept] + int(0, 4) * 100 })
  }
  const visitRows = visits.map((v) => ({ ...v, diagText: v.diag as string }))
  for (let i = 0; i < 31; i++) visitRows[i * 69 + 4].diagText = ''                      // no diagnosis recorded
  for (let i = 0; i < 9; i++) visitRows[i * 233 + 11].patient = 900 + i                 // a patient who does not exist
  for (let i = 0; i < 5; i++) visitRows[i * 400 + 17].date = `2026-0${i + 1}-1${i + 2}`   // dated in the future
  for (let i = 0; i < 40; i++) { const v = visitRows[i * 51 + 2]; v.dept = i % 3 === 0 ? 'Opd' : i % 3 === 1 ? 'opd ' : v.dept === 'OPD' ? 'OPD' : v.dept }
  // 22 visits were keyed twice (same patient, day, department, fee) under two visit numbers
  for (let i = 0; i < 22; i++) { const s = visitRows[i * 97 + 6]; visitRows.push({ ...s, id: 2200 + i + 1 }) }
  const visitLines = ['visit_id,patient_id,visit_date,department,clinician,diagnosis_code,fee', ...visitRows.map((v) => row([v.id, v.patient, v.date, q(v.dept), q(v.clin), v.diagText, v.fee]))]

  // ── dispensing ──
  const disp: string[] = ['dispense_id,visit_id,drug,qty,unit_price']
  let did = 0
  const dispRows: { id: number; visit: number; drug: string; qty: number; price: number }[] = []
  for (let i = 0; i < 1400; i++) {
    const [name, price] = pick(DRUGS)
    dispRows.push({ id: ++did, visit: int(1, 2200), drug: name, qty: int(1, 3), price })
  }
  for (let i = 0; i < 4; i++) dispRows[i * 311 + 20].qty = -dispRows[i * 311 + 20].qty // returned stock keyed as a negative sale
  for (let i = 0; i < 3; i++) dispRows[i * 457 + 33].qty = 0
  for (const d of dispRows) disp.push(row([d.id, d.visit, q(d.drug), d.qty, d.price]))

  // ── insurance claims: about a third of visits are claimed ──
  const claims: string[] = ['claim_id,visit_id,insurer,amount_claimed,amount_paid,status,submitted_on']
  const claimRows: { visit: number; insurer: string; claimed: number; paid: number | null; status: string; on: string }[] = []
  for (let i = 0; i < 740; i++) {
    const v = visits[int(0, 2199)]
    const status = pick(['paid', 'paid', 'paid', 'pending', 'rejected'])
    const claimed = v.fee
    const paid = status === 'paid' ? claimed - (r() < 0.2 ? 100 : 0) : status === 'rejected' ? 0 : null
    claimRows.push({ visit: v.id, insurer: pick(INSURERS), claimed, paid, status, on: day(Math.min(364, Math.round((Date.parse(v.date) - BASE) / DAY) + int(1, 9))) })
  }
  for (let i = 0; i < 12; i++) claimRows[i * 59 + 8].claimed += 700          // claimed more than the clinic charged
  for (let i = 0; i < 3; i++) { const c = claimRows[i * 211 + 14]; c.status = 'paid'; c.paid = c.claimed + 300 } // paid more than claimed
  for (let i = 0; i < 8; i++) claimRows[i * 83 + 30].visit = 5000 + i                // a claim for a visit that was never recorded
  for (let i = 0; i < 20; i++) claimRows.push({ ...claimRows[i * 31 + 2] })      // sent twice
  claimRows.forEach((c, i) => claims.push(row([i + 1, c.visit, c.insurer, c.claimed, c.paid, c.status, c.on])))
  return { patients, visitLines, disp, claims, counts: { patients: patientRows.length, visits: visitRows.length, disp: dispRows.length, claims: claimRows.length } }
}

export function generateClinicDatasets(dir: string): void {
  let have = 0
  try { have = parseInt(fs.readFileSync(path.join(dir, MARKER), 'utf-8'), 10) || 0 } catch { /* first run */ }
  if (have >= CLINIC_VERSION && CLINIC_DATASETS.every((d) => fs.existsSync(path.join(dir, d.file)))) return
  const t = build()
  const files: [string, string[]][] = [['clinic_patients.csv', t.patients], ['clinic_visits.csv', t.visitLines], ['clinic_dispensing.csv', t.disp], ['clinic_claims.csv', t.claims]]
  for (const [f, lines] of files) fs.writeFileSync(path.join(dir, f), lines.join('\n'))
  fs.writeFileSync(path.join(dir, MARKER), String(CLINIC_VERSION))
}

export const CLINIC: Company = {
  id: 'clinic', domain: 'clinic', name: 'Upendo Medical Clinic', blurb: 'A small clinic in Kisumu whose records went wrong in the usual ways. Invented people, fixed numbers.',
  datasets: CLINIC_DATASETS, generate: generateClinicDatasets, exercisePrefixes: ['ex_bp-clinic-'],
}
