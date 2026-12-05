/** Shared parts of every practice company in the universe: the dataset description, the company description and the seeded random numbers. */
export interface CompanyDataset { id: string; name: string; description: string; file: string; table: string; rows: number; cols: string[] }

export interface Company {
  id: string
  /** The tag the company's tables carry in the dataset list. */
  domain: string
  name: string
  blurb: string
  datasets: CompanyDataset[]
  /** Writes the company's CSV files into a folder; idempotent and versioned, and never touches another company's files. */
  generate: (dir: string) => void
  /** A sandbox id (ex_<exercise id>) that starts with one of these belongs to this company. The longest matching prefix wins. */
  exercisePrefixes: string[]
}

/** Small deterministic PRNG (mulberry32): the same seed gives the same data on every machine. */
export function prng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
