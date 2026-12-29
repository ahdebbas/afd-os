// Server-side WHOOP helpers, shared by the /api/whoop/* Vercel functions.
// Never imported by client code — relies on secret env vars (client secret,
// Supabase service-role key) that must never ship to the browser.
import { createClient } from '@supabase/supabase-js'
import crypto from 'node:crypto'

const WHOOP_AUTH = 'https://api.prod.whoop.com/oauth/oauth2/auth'
const WHOOP_TOKEN = 'https://api.prod.whoop.com/oauth/oauth2/token'
const WHOOP_API = 'https://api.prod.whoop.com/developer'
const SCOPES = 'read:cycles offline'

const env = (...keys) => {
  for (const k of keys) if (process.env[k]) return process.env[k]
  return undefined
}

export const config = {
  clientId: env('WHOOP_CLIENT_ID'),
  clientSecret: env('WHOOP_CLIENT_SECRET'),
  redirectUri: env('WHOOP_REDIRECT_URI'),
  appUrl: env('WHOOP_APP_URL') || 'https://afd-os.vercel.app',
  // State is HMAC-signed; falls back to the client secret if no dedicated key set.
  stateSecret: env('WHOOP_STATE_SECRET', 'WHOOP_CLIENT_SECRET'),
  supabaseUrl: env('SUPABASE_URL', 'VITE_SUPABASE_URL'),
  supabaseAnon: env('SUPABASE_ANON_KEY', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY'),
  supabaseService: env('SUPABASE_SERVICE_ROLE_KEY'),
}

// Service-role client: bypasses RLS so functions can write any user's tokens.
const admin = () => createClient(config.supabaseUrl, config.supabaseService, { auth: { persistSession: false } })

// Verify a Supabase user JWT and return its user id (or null).
export async function userIdFromToken(token) {
  if (!token) return null
  const sb = createClient(config.supabaseUrl, config.supabaseAnon, { auth: { persistSession: false } })
  const { data, error } = await sb.auth.getUser(token)
  return error || !data?.user ? null : data.user.id
}

const b64url = s => Buffer.from(s).toString('base64url')
const sign = data => crypto.createHmac('sha256', config.stateSecret).update(data).digest('base64url')

function safeReturnTo(value) {
  if (!value) return config.appUrl
  try {
    const u = new URL(value)
    const app = new URL(config.appUrl)
    if (u.origin === app.origin) return u.origin
    if (/^https?:$/.test(u.protocol) && /^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return u.origin
  } catch { /* invalid return URL */ }
  return config.appUrl
}

// Browser-bound, short-lived and single-use. Only an opaque random proof
// and an account reference go through the redirect. A fresh start invalidates
// any previous attempt. This internal key is excluded from app sync and backup.
const LINK_KEY = 'whoop-authorization-v1'
const windowMs = 10 * 60 * 1000
const cookieName = '__Host-afd-link'
export const linkCookie = value => cookieName + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + (value ? 600 : 0)

export async function makeState(uid, returnTo, db = admin()) {
  const nonce = crypto.randomUUID()
  const cookie = crypto.randomBytes(32).toString('base64url')
  const payload = b64url(JSON.stringify({ uid, returnTo: safeReturnTo(returnTo), ts: Date.now(), nonce }))
  const { error } = await db.from('app_state').upsert({ user_id: uid, key: LINK_KEY, value: { nonce } }, { onConflict: 'user_id,key' })
  if (error) throw new Error('Could not start linking')
  return { state: payload + '.' + sign(payload + '.' + cookie), cookie }
}

export async function readState(state, cookies, db = admin()) {
  const cookie = String(cookies || '').split(/;\s*/).find(c => c.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
  const parts = String(state || '').split('.')
  const [payload, sig] = parts
  if (!cookie || !payload || !sig || parts.length !== 2) return null
  const expected = Buffer.from(sign(payload + '.' + cookie))
  if (expected.length !== Buffer.byteLength(sig) || !crypto.timingSafeEqual(expected, Buffer.from(sig))) return null
  const { uid, returnTo, ts, nonce } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  const age = Date.now() - ts
  if (!uid || !nonce || !Number.isFinite(age) || age < 0 || age > windowMs) return null
  const { data, error } = await db.from('app_state').delete().eq('user_id', uid).eq('key', LINK_KEY).eq('value->>nonce', nonce).select('key')
  return !error && data?.length === 1 ? { uid, returnTo: safeReturnTo(returnTo) } : null
}

export function authorizeUrl(state) {
  const p = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: SCOPES,
    state,
  })
  return `${WHOOP_AUTH}?${p}`
}

async function tokenRequest(params) {
  const r = await fetch(WHOOP_TOKEN, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...params }),
  })
  if (!r.ok) throw new Error(`WHOOP token ${r.status}`)
  return r.json()
}

export const exchangeCode = code =>
  tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: config.redirectUri })

export const refreshTokens = refresh_token =>
  tokenRequest({ grant_type: 'refresh_token', refresh_token, scope: 'offline' })

export async function saveTokens(uid, tok) {
  const expires_at = new Date(Date.now() + (tok.expires_in - 60) * 1000).toISOString()
  const { error } = await admin().from('whoop_tokens').upsert(
    { user_id: uid, access_token: tok.access_token, refresh_token: tok.refresh_token, expires_at, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' },
  )
  if (error) throw new Error(`save tokens: ${error.message}`)
}

export async function clearTokens(uid) {
  const { error } = await admin().from('whoop_tokens').delete().eq('user_id', uid)
  if (error) throw new Error('Could not unlink WHOOP')
}

// Valid access token for uid, refreshing if expired. null if not connected.
export async function validAccessToken(uid) {
  const { data, error } = await admin().from('whoop_tokens').select('*').eq('user_id', uid).maybeSingle()
  if (error) throw new Error('WHOOP connection unavailable')
  if (!data) return null
  if (new Date(data.expires_at).getTime() > Date.now()) return data.access_token
  const tok = await refreshTokens(data.refresh_token)
  if (!tok.refresh_token) tok.refresh_token = data.refresh_token // WHOOP may omit on refresh
  await saveTokens(uid, tok)
  return tok.access_token
}

// Latest (current) cycle's energy expenditure, converted kJ -> kcal.
export async function fetchTodayCalories(accessToken) {
  const r = await fetch(`${WHOOP_API}/v2/cycle?limit=1`, { signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${accessToken}` } })
  if (!r.ok) throw new Error(`WHOOP cycle ${r.status}`)
  const data = await r.json()
  const cycle = data.records?.[0]
  const kj = cycle?.score?.kilojoule
  return {
    kcal: kj == null ? null : Math.round(kj / 4.184),
    strain: cycle?.score?.strain ?? null,
    start: cycle?.start ?? null,
    end: cycle?.end ?? null,
    measuredAt: cycle?.updated_at ?? null,
    cycleId: cycle?.id ?? null,
  }
}

// Compare the same local clock hour on the actual seven preceding calendar
// dates. Missing measurements stay missing, even across DST or a skipped day.
export function compareSamples(rows, timeZone = 'UTC', now = new Date()) {
  const options = { hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }
  let format
  try { format = new Intl.DateTimeFormat('en-CA', { ...options, timeZone }) }
  catch { format = new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' }) }
  const parts = date => Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, +value]))
  const dayNumber = p => Date.UTC(p.year, p.month - 1, p.day) / 86400000
  const today = parts(now)
  const history = new Map()
  let latest = null
  for (const row of rows) {
    const date = new Date(row.captured_at)
    if (!Number.isFinite(+date) || date > now || !Number.isFinite(row.kcal) || row.kcal < 0) continue
    if (!latest || latest < date) latest = date
    const p = parts(date)
    const ago = dayNumber(today) - dayNumber(p)
    if (p.hour === today.hour && ago >= 1 && ago <= 7) history.set(ago, row.kcal)
  }
  const values = [...history.values()]
  return {
    yesterday: history.get(1) ?? null, hour: today.hour,
    weeklyAvg: values.length >= 3 ? Math.round(values.reduce((a,b) => a+b, 0) / values.length) : null,
    days: values.length, lastSampleAt: latest?.toISOString() ?? null,
  }
}

export async function intradayComparison(uid, timeZone) {
  const since = new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString()
  const { data, error } = await admin().from('whoop_samples')
    .select('captured_at,kcal,cycle_id').eq('user_id', uid)
    .gte('captured_at', since).order('captured_at')
  return compareSamples(error ? [] : data || [], timeZone)
}

// Per-day total burn from completed cycles (kJ -> kcal), for the energy-balance
// report. Each cycle ≈ one day; the current (ongoing) cycle is flagged partial.
export async function fetchCycles(accessToken, days = 10) {
  const start = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString()
  const r = await fetch(`${WHOOP_API}/v2/cycle?start=${encodeURIComponent(start)}&limit=25`, {
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!r.ok) throw new Error(`WHOOP cycles ${r.status}`)
  const data = await r.json()
  return (data.records || [])
    .map(c => ({
      date: c.start ? c.start.slice(0, 10) : null, start: c.start, end: c.end, cycleId: c.id,
      kcal: c.score?.kilojoule != null ? Math.round(c.score.kilojoule / 4.184) : null,
      partial: !c.end,
    }))
    .filter(c => c.date && c.kcal != null)
}

// All user ids that have linked WHOOP (for the hourly sampler to iterate).
export async function listConnectedUsers() {
  const { data, error } = await admin().from('whoop_tokens').select('user_id')
  if (error) throw new Error(`list users: ${error.message}`)
  return (data || []).map(r => r.user_id)
}

// Append one intraday snapshot. captured_at is truncated to the hour so the
// cron + opportunistic app-open samples dedupe into one row per clock-hour.
export async function saveSample(uid, { kcal, cycleId }) {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  const { error } = await admin().from('whoop_samples').upsert(
    { user_id: uid, captured_at: d.toISOString(), cycle_id: cycleId, kcal },
    { onConflict: 'user_id,captured_at' },
  )
  if (error) throw new Error(`save sample: ${error.message}`)
}
