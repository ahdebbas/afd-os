// WHOOP redirects here after consent. Validates state, exchanges the code for
// tokens, stores them for the user, then bounces back into the app.
import { config, readState, linkCookie, exchangeCode, saveTokens } from '../../lib/whoop.js'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Set-Cookie', linkCookie(''))
  let appUrl = config.appUrl
  const back = status => res.redirect(302, `${appUrl}/?whoop=${status}`)
  try {
    const state = await readState(req.query.state, req.headers.cookie)
    if (!state?.uid) return back('badstate')
    appUrl = state.returnTo || config.appUrl
    if (req.query.error || typeof req.query.code !== 'string') return back('denied')
    const tok = await exchangeCode(req.query.code)
    await saveTokens(state.uid, tok)
    back('connected')
  } catch {
    back('error')
  }
}
