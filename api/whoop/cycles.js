// Per-day total burn from recent WHOOP cycles, for the energy-balance report.
import { userIdFromToken, validAccessToken, fetchCycles } from '../../lib/whoop.js'
import { handleNativeCors } from '../../lib/cors.js'

export default async function handler(req, res) {
  if (handleNativeCors(req, res, 'GET')) return
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.status(405).end()
  try {
    const auth = req.headers.authorization || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
    const uid = await userIdFromToken(token)
    if (!uid) return res.status(401).json({ error: 'Not authenticated' })

    const access = await validAccessToken(uid)
    if (!access) return res.status(200).json({ connected: false })

    const cycles = await fetchCycles(access, 10)
    res.status(200).json({ connected: true, cycles })
  } catch {
    res.status(503).json({ error: 'WHOOP unavailable' })
  }
}
