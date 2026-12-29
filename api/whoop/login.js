import { config, userIdFromToken, makeState, authorizeUrl, linkCookie } from '../../lib/whoop.js'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  if (!config.clientId || !config.redirectUri || !config.stateSecret) return res.status(503).json({ error: 'WHOOP is not configured' })
  try {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
    const uid = token && await userIdFromToken(token)
    if (!uid) return res.status(401).json({ error: 'Not authenticated' })
    const { state, cookie } = await makeState(uid, req.body?.returnTo)
    res.setHeader('Set-Cookie', linkCookie(cookie))
    res.status(200).json({ url: authorizeUrl(state) })
  } catch {
    res.status(503).json({ error: 'Could not connect WHOOP. Try again.' })
  }
}
