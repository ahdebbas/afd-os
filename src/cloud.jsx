import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import './eclipse.css'
import { Check, Cloud, Eye, EyeOff, LogOut, Mail, Shield, TriangleAlert } from 'lucide-react'
import { saveSnapshot, storedRecord, matchesStored, CLOUD_STATE_KEYS, clearCloudSyncSink, confirmCloudStateSynced, hasUnsyncedCloudState, isCloudStateDirty, isBlocked, setCloudSyncSink, shouldPreserveHydrationChange, resetSaveState, reconcileRemote, retryDrafts, writeBatch, journalKey, CLOUD_OWNER as CLOUD_USER_KEY, CLOUD_DIRTY_KEYS } from './cloudSync'
import { hasSupabaseConfig, supabase } from './supabase'

const CloudCtx = createContext(null)
const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY
import { conditionalWrite, withDeadline } from './cloudRecords'
import { useSaveStatus } from './hooks'
import { clearCheckpoint, recoverRestore } from './backup'
import { useMoneyPrivacy } from './mobile/Preferences'

const owner = () => {
  try { return localStorage.getItem(CLOUD_USER_KEY) } catch { return null }
}
const encode = value => value === null ? { __afdNull: true } : value
const decode = value => value?.__afdNull === true ? null : value

function TurnstileCaptcha({ onToken, resetSignal }) {
  const boxRef = useRef(null)
  const widgetRef = useRef(null)

  useEffect(() => {
    if (!turnstileSiteKey || !boxRef.current) return
    let cancelled = false
    const render = () => {
      if (cancelled || !window.turnstile || !boxRef.current || widgetRef.current != null) return
      widgetRef.current = window.turnstile.render(boxRef.current, {
        sitekey: turnstileSiteKey,
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      })
    }

    if (window.turnstile) render()
    else {
      let script = document.querySelector('script[data-turnstile]')
      if (!script) {
        script = document.createElement('script')
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        script.defer = true
        script.dataset.turnstile = 'true'
        document.head.appendChild(script)
      }
      script.addEventListener('load', render, { once: true })
    }

    return () => {
      cancelled = true
      if (window.turnstile && widgetRef.current != null) window.turnstile.remove(widgetRef.current)
      widgetRef.current = null
    }
  }, [onToken])

  useEffect(() => {
    if (!window.turnstile || widgetRef.current == null) return
    window.turnstile.reset(widgetRef.current)
    onToken('')
  }, [resetSignal, onToken])

  if (!turnstileSiteKey) return null
  return <div ref={boxRef} className="min-h-[65px] flex justify-center" />
}

function ConfigMissing() {
  return (
    <div className="min-h-dvh w-full max-w-md mx-auto flex items-center justify-center px-6">
      <section className="panel p-6" style={{ '--acc': 'var(--acc-os)' }}>
        <div className="w-11 h-11 rounded-2xl acc-chip flex items-center justify-center mb-4">
          <TriangleAlert size={20} strokeWidth={2.5} />
        </div>
        <h1 className="display text-[34px] leading-none font-bold t1">Supabase setup</h1>
        <p className="text-sm t2 mt-3 leading-relaxed">
          Add your Supabase URL and publishable key to a local .env file, then restart the dev server.
        </p>
        <div className="mt-4 panel-2 rounded-2xl p-4 mono text-[10px] t2 leading-relaxed">
          VITE_SUPABASE_URL=...<br />
          VITE_SUPABASE_PUBLISHABLE_KEY=...
        </div>
      </section>
    </div>
  )
}

function AuthScreen() {
  const { signIn, signUp, authBusy, authError, authMessage } = useCloud()
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaReset, setCaptchaReset] = useState(0)

  const submit = async e => {
    e.preventDefault()
    if (mode === 'signup') await signUp(email, password, captchaToken)
    else await signIn(email, password, captchaToken)
    setCaptchaReset(v => v + 1)
  }

  const captchaRequired = Boolean(turnstileSiteKey)

  return (
    <div className="auth-screen min-h-dvh w-full mx-auto flex items-center justify-center px-6">
      <section className="panel p-6 w-full" style={{ '--acc': 'var(--acc-os)' }}>
        <div className="w-12 h-12 rounded-2xl acc-chip flex items-center justify-center mb-5">
          <Shield size={22} strokeWidth={2.5} />
        </div>
        <h1 className="display text-[42px] leading-none font-bold t1">afd-os</h1>
        <p className="text-sm t2 mt-2 leading-relaxed">Your food, training and finances. Together, on every device.</p>

        <form onSubmit={submit} className="mt-6 space-y-3">
          <label className="block">
            <span className="mono text-[10px] tracking-[0.14em] uppercase t2 font-semibold">Email</span>
            <div className="field mt-1.5 rounded-xl px-3 py-2.5 flex items-center gap-2">
              <Mail size={15} className="t3" />
              <input value={email} onChange={e => setEmail(e.target.value)} type="email" required
                className="bg-transparent outline-none flex-1 text-sm t1" autoComplete="email" />
            </div>
          </label>
          <label className="block">
            <span className="mono text-[10px] tracking-[0.14em] uppercase t2 font-semibold">Password</span>
            <input id="auth-password" value={password} onChange={e => setPassword(e.target.value)} type={passwordVisible ? 'text' : 'password'} required minLength={6}
              className="field mt-1.5 rounded-xl px-3 py-2.5 w-full text-sm outline-none" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
          </label>
          <button type="button" className="auth-password-toggle" aria-controls="auth-password" aria-pressed={passwordVisible} onClick={() => setPasswordVisible(value => !value)}>
            {passwordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
            {passwordVisible ? 'Hide password' : 'Show password'}
          </button>
          <TurnstileCaptcha onToken={setCaptchaToken} resetSignal={captchaReset} />
          {!turnstileSiteKey && authError?.includes('captcha') && (
            <p className="text-[12px] down leading-relaxed" role="alert">
              Supabase captcha is enabled. Set VITE_TURNSTILE_SITE_KEY in the app environment or disable captcha protection in Supabase Auth.
            </p>
          )}
          {authError && <p className="text-[12px] down leading-relaxed" role="alert">{authError}</p>}
          {authMessage && <p className="text-[12px] up leading-relaxed" role="status">{authMessage}</p>}
          <button disabled={authBusy || !email || password.length < 6 || (captchaRequired && !captchaToken)}
            className="press w-full rounded-xl py-3.5 font-bold text-sm acc-chip disabled:opacity-40 disabled:cursor-not-allowed">
            {authBusy ? 'Working...' : mode === 'signup' ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <button onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}
          className="press mt-4 w-full chip rounded-xl py-3 mono text-[10px] tracking-[0.12em] uppercase t2 font-semibold">
          {mode === 'signup' ? 'Already have an account' : 'Create a new account'}
        </button>
      </section>
    </div>
  )
}

function EclipseLaunch({ loading }) {
  const [visible, setVisible] = useState(loading)
  if (loading && !visible) setVisible(true)
  useEffect(() => {
    if (loading) return
    // Only the outgoing overlay stays mounted during the fade.
    const timer = setTimeout(() => setVisible(false), 400)
    return () => clearTimeout(timer)
  }, [loading])

  if (!loading && !visible) return null
  return (
    <div className="eclipse-launch" aria-hidden={!loading} role="status">
      <span className="sr-only">Loading your data</span>
      <div className="eclipse-brand" aria-hidden="true">
        <div className="eclipse-mark"><i /><i /><i /></div>
        <span>afd-os</span>
      </div>
      <span className="eclipse-globe" aria-hidden="true" />
    </div>
  )
}

function HydrationError({ error, onRetry }) {
  return (
    <div className="min-h-dvh w-full max-w-md mx-auto flex items-center justify-center px-6">
      <section className="panel p-6 w-full text-center" style={{ '--acc': 'var(--acc-os)' }}>
        <Cloud size={22} className="mx-auto acc" />
        <p className="mono text-[10px] tracking-[0.18em] uppercase t2 mt-4">Could not load cloud state</p>
        <p className="text-sm down mt-3" role="alert">{error}</p>
        <p className="text-[12px] t2 mt-3">Uploads are paused so empty local data cannot replace your saved records.</p>
        <button onClick={onRetry} className="press acc-chip rounded-xl px-4 py-3 mt-4 text-sm font-semibold">Retry cloud sync</button>
      </section>
    </div>
  )
}

export function CloudProvider({ children }) {
  const sessionUserRef = useRef(null)
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [cloudReady, setCloudReady] = useState(false)
  const [hydrationAttempt, setHydrationAttempt] = useState(0)
  const [syncStatus, setSyncStatus] = useState('idle')
  const [syncError, setSyncError] = useState(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState(null)
  const [authMessage, setAuthMessage] = useState(null)
  const userId = session?.user?.id ?? null
  const cachedUserId = owner()
  const hasCachedState = Boolean(cachedUserId && (!userId || cachedUserId === userId))
  const retrySync = useCallback(() => {
    if (!retryDrafts()) {
      setSyncError('Free device storage and retry the unsaved changes first.')
      return
    }
    setCloudReady(false)
    setSyncStatus('syncing')
    setSyncError(null)
    setHydrationAttempt(attempt => attempt + 1)
  }, [])

  useEffect(() => {
    if (!supabase) return
    let mounted = true
    withDeadline(() => supabase.auth.getSession()).then(({ data }) => {
      if (!mounted) return
      sessionUserRef.current = data.session?.user?.id ?? null
      setSession(data.session)
      setAuthLoading(false)
    }).catch(error => {
      if (!mounted) return
      setAuthError(error?.message || 'Could not restore your session')
      setAuthLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const nextUserId = nextSession?.user?.id ?? null
      if (sessionUserRef.current !== nextUserId) setCloudReady(false)
      sessionUserRef.current = nextUserId
      setSession(nextSession)
    })
    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!supabase || !userId) {
      clearCloudSyncSink()
      return
    }

    let cancelled = false
    const hydrationUserId = owner()
    const versions = new Map()
    const syncFailure = error => {
      if (cancelled) return
      setSyncStatus('error')
      setSyncError(error?.name === 'QuotaExceededError'
        ? 'Device storage is full. Your saved records are unchanged.'
        : error?.message || 'Could not sync this account. Please retry.')
    }

    const connectSync = () => {
      setCloudSyncSink(async batch => {
        if (cancelled || owner() !== userId) return false
        setSyncStatus('syncing')
        setSyncError(null)
        try {
          for (const { key, value } of batch) {
            if (cancelled || owner() !== userId) return false
            if (!isCloudStateDirty(key) || isBlocked(key) || !matchesStored(key, value)) continue
            const result = await withDeadline(signal => conditionalWrite(supabase, userId, key, encode(value), versions.get(key), signal))
            if (cancelled || owner() !== userId) return false
            if (result.revision) {
              versions.set(key, result.revision)
              confirmCloudStateSynced(key, value)
            } else {
              versions.set(key, result.current?.updated_at)
              if (!isBlocked(key)) reconcileRemote(key, decode(result.current?.value))
            }
          }
          setSyncStatus('synced')
          return true
        } catch (error) {
          syncFailure(error)
          return false
        }
      })
    }

    const hydrate = async () => {
      setSyncStatus('syncing')
      setSyncError(null)
      recoverRestore()
      const localSnapshot = new Map(CLOUD_STATE_KEYS.map(key => [key, localStorage.getItem(key)]))
      const { data, error } = await withDeadline(signal => supabase.from('app_state')
        .select('key,value,updated_at').eq('user_id', userId).order('key').abortSignal(signal))
      if (cancelled) return
      if (error) throw error
      if (!Array.isArray(data) || data.some(row => typeof row?.key !== 'string' || !row.updated_at || !Object.hasOwn(row, 'value'))) {
        throw new Error('The cloud returned an invalid state response')
      }
      if (owner() !== hydrationUserId) throw new Error('Account changed during sync. Retry to load the current data.')
      const rows = new Map(data.map(row => [row.key, decode(row.value)]))
      for (const row of data) versions.set(row.key, row.updated_at)
      const changes = new Map()
      const preserve = []
      if (hydrationUserId && hydrationUserId !== userId) {
        // Stash unsent records for their original owner across involuntary
        // account changes. Never enqueue them into the incoming session.
        const previous = CLOUD_STATE_KEYS.filter(isCloudStateDirty).map(key => [key, localStorage.getItem(key), localStorage.getItem(journalKey(key))])
        if (previous.length) changes.set('afd-deferred:' + hydrationUserId, JSON.stringify(previous))
        changes.set(CLOUD_DIRTY_KEYS, null)
      }
      const deferred = new Map(JSON.parse(localStorage.getItem('afd-deferred:' + userId) || '[]').map(([key, value, journal]) => [key, { value, journal }]))
      for (const key of CLOUD_STATE_KEYS) {
        const localChanged = localStorage.getItem(key) !== localSnapshot.get(key)
        const migratingLocal = ['afd-program-v2', 'afd-fit-exercise-progress', 'afd-food-sync-seen'].includes(key)
          && !rows.has(key) && localSnapshot.get(key) != null
        if (deferred.has(key)) {
          const edit = deferred.get(key)
          changes.set(key, edit.value)
          changes.set(journalKey(key), edit.journal)
          preserve.push(key)
        } else if (shouldPreserveHydrationChange(hydrationUserId, userId, localChanged || migratingLocal, isCloudStateDirty(key))) {
          preserve.push(key)
        } else {
          changes.set(key, storedRecord(rows.get(key)))
          changes.set(journalKey(key), null)
        }
      }
      changes.set('afd-deferred:' + userId, null)
      changes.set(CLOUD_DIRTY_KEYS, preserve.length ? JSON.stringify(preserve) : null)
      changes.set(CLOUD_USER_KEY, userId)
      if (saveSnapshot().failed.length) throw new Error('Save pending changes on this device before switching accounts.')
      writeBatch(changes)
      clearCloudSyncSink()
      resetSaveState()
      for (const key of preserve) reconcileRemote(key, rows.get(key))
      setCloudReady(true)
      setSyncStatus('synced')
      connectSync()
    }

    void hydrate().catch(syncFailure)
    return () => {
      cancelled = true
      clearCloudSyncSink()
    }
  }, [hydrationAttempt, userId])

  const signIn = async (email, password, captchaToken) => {
    setAuthBusy(true)
    setAuthError(null)
    setAuthMessage(null)
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: captchaToken ? { captchaToken } : undefined,
    })
    if (error) setAuthError(error.message)
    else if (data.session) {
      setSession(data.session)
      setCloudReady(false)
    }
    setAuthBusy(false)
  }

  const signUp = async (email, password, captchaToken) => {
    setAuthBusy(true)
    setAuthError(null)
    setAuthMessage(null)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: captchaToken ? { captchaToken } : undefined,
    })
    if (error) setAuthError(error.message)
    else if (!data.session) setAuthMessage('Account created. Check your email to confirm it, then sign in.')
    else {
      setAuthMessage('Account created. Loading your workspace...')
      setSession(data.session)
      setCloudReady(false)
    }
    setAuthBusy(false)
  }

  const signOut = async () => {
    if (hasUnsyncedCloudState()) {
      setSyncError('Changes are still waiting to sync. Keep this session open and retry sign-out after syncing, or export a backup first.')
      setSyncStatus('error')
      return
    }
    const { error } = await supabase.auth.signOut()
    if (error) {
      setSyncError(error.message)
      setSyncStatus('error')
      return
    }
    clearCloudSyncSink()
    clearCheckpoint()
    for (const key of CLOUD_STATE_KEYS) {
      localStorage.removeItem(key)
      localStorage.removeItem(journalKey(key))
    }
    localStorage.removeItem('afd-daily-briefing')
    resetSaveState()
    localStorage.removeItem(CLOUD_USER_KEY)
  }

  const value = useMemo(() => ({
    session,
    user: session?.user ?? null,
    cloudReady,
    syncStatus,
    syncError,
    authBusy,
    authError,
    authMessage,
    signIn,
    signUp,
    signOut,
    retrySync,
  }), [session, cloudReady, syncStatus, syncError, authBusy, authError, authMessage, retrySync])

  if (!hasSupabaseConfig) return <ConfigMissing />


  const showWorkspace = cloudReady || (hasCachedState && syncStatus === 'error')

  return (
    <CloudCtx.Provider value={value}>
      <EclipseLaunch loading={authLoading || Boolean(session && !showWorkspace && !syncError)} />
      {!authLoading && (!session ? <AuthScreen /> : showWorkspace ? children :
        syncError ? <HydrationError error={syncError} onRetry={retrySync} /> : null)}
    </CloudCtx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useCloud = () => useContext(CloudCtx)

export function CloudStatus() {
  const cloud = useCloud()
  const [hidden,hide] = useMoneyPrivacy()
  const { failed, pending, conflicts, retry, resolve } = useSaveStatus()
  const [message, setMessage] = useState('')
  if (!cloud?.user) return null
  const label = failed.length ? 'Save failed' : conflicts.length ? 'Review changes' : cloud.syncStatus === 'error' ? 'Sync error' : pending ? pending + ' pending' : cloud.syncStatus === 'syncing' ? 'Syncing' : 'Synced'
  const Icon = label === 'Synced' ? Check : Cloud
  return (
    <div className="panel-2 rounded-2xl px-4 py-3" style={{ '--acc': cloud.syncStatus === 'error' ? 'var(--down)' : 'var(--acc-os)' }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="mono text-[10px] tracking-[0.14em] uppercase t2 font-semibold flex items-center gap-2">
            <Icon size={13} className="acc" /> {label}
          </p>
          <p className="text-[12px] t3 mt-1 truncate">{cloud.user.email}</p>
          {failed.length > 0 && <>
            <p className="text-sm down" role="alert">{failed.length} changes are in memory only. Keep this window open.</p>
            <button className="min-h-11 acc" type="button" onClick={() => retry()}>Retry save</button>
          </>}
          {conflicts.map(item => <section key={item.key} className="mt-3 text-sm">
            <b>{item.key.replace(/^afd-/, '').replaceAll('-', ' ')}</b>
            {hidden && ['afd-finance','afd-finance-snapshots','afd-cash-pulse','afd-home-v1'].includes(item.key)
              ? <button className="day-line" onClick={()=>hide(false)}>Show balances to compare edits</button> : <>
            <p className="t2">Both devices edited these records. Choose which version to keep for the conflicts below.</p>
            {item.conflicts.map(c => <details key={c.path}>
              <summary className="py-3 cursor-pointer">{c.path}</summary>
              {['local','remote'].map(source => <div key={source}>
                <b>{source === 'local' ? 'This device' : 'Cloud'}</b>
                <pre className="text-xs whitespace-pre-wrap break-all max-h-48 overflow-y-auto">{JSON.stringify(c[source], null, 2) ?? 'Removed'}</pre>
              </div>)}
            </details>)}
            <div className="flex flex-wrap gap-2">
              {['local','remote'].map(source => <button key={source} className="min-h-11 rounded-lg px-2 acc-chip" type="button"
                onClick={() => setMessage(resolve(item.key, source) ? '' : 'Could not apply changes. Check device storage.')}>
                {source === 'local' ? 'Keep device edits' : 'Keep cloud edits'}
              </button>)}
            </div>
          </>}
          </section>)}
          {message && <p role="alert" className="down">{message}</p>}
          {cloud.syncError && <p className="text-[12px] down mt-1 leading-relaxed">{cloud.syncError}</p>}
          {cloud.syncStatus === 'error' && <button onClick={cloud.retrySync} className="press acc-chip rounded-lg px-3 py-2 mt-2 text-[12px] font-semibold">Retry cloud sync</button>}
        </div>
        <button onClick={cloud.signOut} className="press chip rounded-xl w-9 h-9 flex items-center justify-center t2" aria-label="Sign out">
          <LogOut size={15} strokeWidth={2.25} />
        </button>
      </div>
    </div>
  )
}
