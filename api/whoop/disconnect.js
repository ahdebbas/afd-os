// Unlinks WHOOP by deleting the user's stored tokens.
import { userIdFromToken, clearTokens } from '../../lib/whoop.js'
import { handleNativeCors } from '../../lib/cors.js'

export default async function handler(req, res) {
  if (handleNativeCors(req, res, 'POST')) return
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const auth = req.headers.authorization || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
    const uid = await userIdFromToken(token)
    if (!uid) return res.status(401).json({ error: 'Not authenticated' })
    await clearTokens(uid)
    res.status(200).json({ connected: false })
  } catch {
    res.status(503).json({ error: 'WHOOP unavailable' })
  }
}
