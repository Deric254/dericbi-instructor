// "Move to another computer": the learner's account, progress, AI keys and settings in ONE file, locked with a passphrase
// they choose. The file holds secrets (the password hash and the AI keys), so it is encrypted with AES-256-GCM under a key
// made from the passphrase with scrypt: without the passphrase it is unreadable, and any change to it is detected.
// The licence is never in it (a licence belongs to one install), and neither is the owner key.
import crypto from 'crypto'
import { v4 as uuidv4 } from 'uuid'
import { getDb } from '../db/database'
import { exportProgress, importProgress } from './backup.service'
import { PROVIDERS, getApiKey, saveApiKey } from './ai.service'
import { createSession, getUserById, type AuthResult } from './auth.service'

export const TRANSFER_FORMAT = 'dericbi-transfer'
export const TRANSFER_VERSION = 1
export const MIN_PASSPHRASE = 8
export const MAX_TRANSFER_BYTES = 80 * 1024 * 1024
const SCRYPT = { N: 1 << 15, r: 8, p: 1 }
const AAD = Buffer.from(`${TRANSFER_FORMAT}/${TRANSFER_VERSION}`)

interface Envelope { format: string; version: number; kdf: 'scrypt'; N: number; r: number; p: number; salt: string; iv: string; tag: string; data: string }

const derive = (passphrase: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> =>
  new Promise((resolve, reject) => crypto.scrypt(passphrase.normalize('NFKC'), salt, 32, { N, r, p, maxmem: 256 * N * r }, (e, k) => (e ? reject(e) : resolve(k))))

/** Locks any JSON value with a passphrase. */
export async function seal(value: unknown, passphrase: string): Promise<string> {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', await derive(passphrase, salt, SCRYPT.N, SCRYPT.r, SCRYPT.p), iv)
  cipher.setAAD(AAD)
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  const env: Envelope = { format: TRANSFER_FORMAT, version: TRANSFER_VERSION, kdf: 'scrypt', ...SCRYPT, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }
  return JSON.stringify(env)
}

export interface OpenResult { ok: boolean; value?: unknown; error?: string }

/** Opens a sealed file. A wrong passphrase and a damaged file look the same, on purpose. */
export async function open(text: string, passphrase: string): Promise<OpenResult> {
  let env: Partial<Envelope>
  try { env = JSON.parse(text) } catch { return { ok: false, error: 'That file is not a DericBI transfer backup.' } }
  if (!env || env.format !== TRANSFER_FORMAT) return { ok: false, error: 'That file is not a DericBI transfer backup.' }
  if (env.version !== TRANSFER_VERSION) return { ok: false, error: 'This backup was made by a different version of the app.' }
  const isB64 = (x: unknown) => typeof x === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(x)
  // the cost settings come from the file, so they are bounded: a hostile file cannot make this machine run out of memory
  const sane = env.kdf === 'scrypt' && Number.isInteger(env.N) && env.N! >= 1 << 14 && env.N! <= 1 << 17 && (env.N! & (env.N! - 1)) === 0 && env.r === 8 && env.p === 1
  if (!sane || !isB64(env.salt) || !isB64(env.iv) || !isB64(env.tag) || !isB64(env.data)) return { ok: false, error: 'That backup file is damaged.' }
  const wrong: OpenResult = { ok: false, error: 'Wrong passphrase, or the file is damaged.' }
  try {
    const iv = Buffer.from(env.iv!, 'base64'), tag = Buffer.from(env.tag!, 'base64')
    if (iv.length !== 12 || tag.length !== 16) return { ok: false, error: 'That backup file is damaged.' }
    const decipher = crypto.createDecipheriv('aes-256-gcm', await derive(String(passphrase ?? ''), Buffer.from(env.salt!, 'base64'), env.N!, env.r!, env.p!), iv)
    decipher.setAAD(AAD); decipher.setAuthTag(tag)
    const plain = Buffer.concat([decipher.update(Buffer.from(env.data!, 'base64')), decipher.final()]).toString('utf8')
    return { ok: true, value: JSON.parse(plain) }
  } catch { return wrong }
}

interface Payload {
  account: { id: string; name: string; email: string; password_hash: string; experience_level: string; learning_goals: string; avatar_color: string; is_admin: number }
  security: { question: string; answer_hash: string } | null
  api_keys: { provider: string; key: string }[]
  settings: Record<string, string>
  progress: ReturnType<typeof exportProgress>
}

const SETTING_KEYS = (): string[] => ['ai_provider', ...Object.keys(PROVIDERS).map((p) => `${p}_model`)]

/** Everything this learner has, sealed with their passphrase. */
export async function exportTransfer(userId: string, passphrase: unknown): Promise<{ success: boolean; text?: string; error?: string }> {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE) return { success: false, error: `Choose a passphrase of at least ${MIN_PASSPHRASE} characters.` }
  const db = getDb()
  const account = db.prepare('SELECT id, name, email, password_hash, experience_level, learning_goals, avatar_color, is_admin FROM users WHERE id = ?').get(userId) as Payload['account'] | undefined
  if (!account) return { success: false, error: 'Your session has expired. Please sign in again.' }
  const q = db.prepare('SELECT value FROM app_settings WHERE key = ?')
  const sq = q.get(`security_q_${userId}`) as { value: string } | undefined
  const sa = q.get(`security_a_${userId}`) as { value: string } | undefined
  const settings: Record<string, string> = {}
  for (const k of SETTING_KEYS()) { const r = q.get(k) as { value: string } | undefined; if (r?.value) settings[k] = r.value }
  const api_keys: Payload['api_keys'] = []
  for (const provider of Object.keys(PROVIDERS)) { const key = getApiKey(userId, provider); if (key) api_keys.push({ provider, key }) }
  const payload: Payload = { account, security: sq && sa ? { question: sq.value, answer_hash: sa.value } : null, api_keys, settings, progress: exportProgress(userId) }
  return { success: true, text: await seal(payload, passphrase) }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.length > 0 && x.length <= max

/**
 * Opens a transfer file and creates the account on THIS computer: the same name, email and password as before, with
 * progress, notes, tutor chats, databases, AI keys and settings in place, and signs the learner in. It refuses when
 * the email already has an account here (nothing is ever overwritten).
 */
export async function restoreTransfer(fileText: string, passphrase: unknown): Promise<AuthResult & { restored?: number }> {
  const opened = await open(fileText, typeof passphrase === 'string' ? passphrase : '')
  if (!opened.ok) return { success: false, error: opened.error }
  const p = opened.value as Partial<Payload> | null
  const a = p?.account
  if (!a || !text(a.name, 200) || !text(a.email, 320) || !EMAIL.test(a.email) || typeof a.password_hash !== 'string' || !/^\$2[aby]\$\d\d\$.{53}$/.test(a.password_hash) || !p?.progress) {
    return { success: false, error: 'That backup does not contain a usable account.' }
  }
  const db = getDb()
  if (db.prepare('SELECT 1 FROM users WHERE lower(trim(email)) = lower(trim(?))').get(a.email)) {
    return { success: false, error: 'An account with this email is already on this computer. Sign in with it, then use Restore from a file in Settings to add your progress.' }
  }
  const levels = ['beginner', 'junior', 'analyst', 'senior', 'consultant']
  const level = levels.includes(a.experience_level) ? a.experience_level : 'beginner'
  let goals = '[]'
  try { const g = JSON.parse(a.learning_goals); if (Array.isArray(g) && g.length <= 20 && g.every((x) => typeof x === 'string' && x.length <= 200)) goals = JSON.stringify(g) } catch { /* default */ }
  const color = typeof a.avatar_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(a.avatar_color) ? a.avatar_color : '#49A078'
  const id = typeof a.id === 'string' && /^[\w-]{8,64}$/.test(a.id) && !db.prepare('SELECT 1 FROM users WHERE id = ?').get(a.id) ? a.id : uuidv4()
  // the first account on a brand-new install keeps the admin right it had; on a computer that already has accounts nobody is promoted by a file
  const first = (db.prepare('SELECT COUNT(*) c FROM users').get() as { c: number }).c === 0
  const admin = first && a.is_admin === 1 ? 1 : 0

  db.transaction(() => {
    db.prepare('INSERT INTO users (id, name, email, password_hash, experience_level, learning_goals, avatar_color, is_admin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, a.name, a.email, a.password_hash, level, goals, color, admin)
    for (const skill of ['sql', 'excel', 'python', 'powerbi', 'statistics', 'business_thinking']) db.prepare('INSERT OR IGNORE INTO skill_ratings (id, user_id, skill, score) VALUES (?, ?, ?, 0)').run(uuidv4(), id, skill)
    db.prepare('INSERT OR IGNORE INTO analyst_ranks (id, user_id) VALUES (?, ?)').run(uuidv4(), id)
  })()
  try { require('./setup.service').setupNewUser(id) } catch (e: any) { console.error('[transfer] setupNewUser failed:', e?.message) }

  const put = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  if (p.security && text(p.security.question, 500) && /^[0-9a-f]{64}$/.test(String(p.security.answer_hash))) {
    put.run(`security_q_${id}`, p.security.question); put.run(`security_a_${id}`, p.security.answer_hash)
  }
  for (const k of SETTING_KEYS()) {                       // what this computer already chose is kept
    const v = p.settings?.[k]
    if (text(v, 200) && !db.prepare('SELECT 1 FROM app_settings WHERE key = ?').get(k)) put.run(k, v)
  }
  for (const k of p.api_keys ?? []) if (k && typeof k.provider === 'string' && Object.keys(PROVIDERS).includes(k.provider) && text(k.key, 1000)) saveApiKey(id, k.provider, k.key)

  const r = importProgress(id, p.progress)
  const token = await createSession(id)
  return { success: true, user: getUserById(id)!, token, restored: r.added ?? 0 }
}
