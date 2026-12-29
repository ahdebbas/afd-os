import usePhone from './mobile/usePhone'
import { rememberTrigger, tactileTap, useDockMarker } from './mobile/motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { House, Wallet, ChartNoAxesColumnIncreasing, UtensilsCrossed, Dumbbell, Sun, Moon, Settings, Download, Upload, ArrowUp, Target, Timer, ShieldAlert } from 'lucide-react'
import { OsProvider, useOs } from './os'
import { QuotesProvider } from './quotes'
import { FoodProvider, useFood } from './store'
import { CloudProvider, CloudStatus } from './cloud'
import { Sheet } from './ui'
import { MealPicker } from './FoodActions'
import Today from './screens/Today'
import Finance from './screens/Finance'
import Cash from './screens/Cash'
import Food from './screens/Food'
import Fitness from './screens/Fitness'
import { usePersistentState, useSaveStatus } from './hooks'
import { useHomeGoals } from './useHomeGoals'
import { Reminders, useMoneyPrivacy } from './mobile/Preferences'
import { exportData, previewBackup, commitBackup, hasCheckpoint, previewCheckpoint } from './backup'
import BrandMark from './BrandMark'
import OsNotice from './OsNotice'

const TABS = [
  { id: 'today', label: 'Today', Icon: House },
  { id: 'finance', label: 'Finance', Icon: ChartNoAxesColumnIncreasing },
  { id: 'cash', label: 'Cash', Icon: Wallet },
  { id: 'food', label: 'Food', Icon: UtensilsCrossed },
  { id: 'fitness', label: 'Fitness', Icon: Dumbbell },
]

function isTextEntry(element) {
  if (!(element instanceof HTMLElement)) return false
  if (element.isContentEditable) return true
  if (element instanceof HTMLTextAreaElement) return !element.disabled && !element.readOnly
  return element instanceof HTMLInputElement && !element.disabled && !element.readOnly &&
    !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(element.type)
}

function ModuleScreen({ tabId, active, onTabChange, onOpenLog, onOpenSettings, dark, onToggleTheme }) {
  if (tabId === 'today') return <Today active={active} goTo={onTabChange} openLog={onOpenLog} onOpenSettings={onOpenSettings} dark={dark} onToggleTheme={onToggleTheme} />
  if (tabId === 'finance') return <Finance goTo={onTabChange} active={active} />
  if (tabId === 'cash') return <Cash active={active} />
  if (tabId === 'food') return <Food active={active} />
  return <Fitness active={active} onNavigate={onTabChange} />
}

function QuickLog({ open, onClose }) {
  const { addEntry, remaining, proteinLeft } = useFood()
  
  const [form, setForm] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '' })

  const logManual = (e) => {
    e.preventDefault()
    if (!form.kcal) return
    const entry = {
      name: form.name || 'Quick log',
      kcal: +form.kcal || 0,
      protein: +form.protein || 0,
      carbs: +form.carbs || 0,
      fat: +form.fat || 0,
      emoji: '🍽️'
    }
    const id = 'temp-' + Date.now()
    if (!addEntry({ ...entry, id })) return
    setForm({ name: '', kcal: '', protein: '', carbs: '', fat: '' })
  }

  return (
    <Sheet open={open} onClose={onClose} title="Quick log">
      <div className="flex items-center justify-between mb-4 panel-2 rounded-2xl px-4 py-3" style={{ '--acc': 'var(--acc-food)' }}>
        <div>
          <span className="display text-[30px] leading-none font-bold t1">{Math.max(0, remaining).toLocaleString()}</span>
          <span className="mono text-[10px] tracking-[0.18em] uppercase t3 ml-2">kcal left</span>
        </div>
        <div className="text-right">
          <span className="display text-[30px] leading-none font-bold t1">{Math.max(0, proteinLeft)}</span>
          <span className="mono text-[10px] tracking-[0.18em] uppercase t3 ml-2">g prot left</span>
        </div>
      </div>
      
      <MealPicker />
      <details className="panel rounded-2xl p-3"><summary>Enter calories manually</summary>
      <form onSubmit={logManual} className="mb-4 space-y-2 panel-2 rounded-2xl p-3" style={{ '--acc': 'var(--acc-food)' }}>
        <input value={form.name} onChange={e => setForm({...form, name: e.target.value})}
          placeholder="What did you eat?" className="field w-full rounded-xl px-3 py-2 text-sm outline-none" />
        <div className="quick-log-fields">
          <input value={form.kcal} onChange={e => setForm({...form, kcal: e.target.value})}
            placeholder="kcal" aria-label="Calories" type="number" min="0" inputMode="numeric" required className="field min-w-0 rounded-xl px-2 py-2 text-sm outline-none" />
          <input value={form.protein} onChange={e => setForm({...form, protein: e.target.value})}
            placeholder="P" aria-label="Protein" type="number" min="0" inputMode="numeric" className="field min-w-0 rounded-xl px-2 py-2 text-sm outline-none" />
          <input value={form.carbs} onChange={e => setForm({...form, carbs: e.target.value})}
            placeholder="C" aria-label="Carbs" type="number" min="0" inputMode="numeric" className="field min-w-0 rounded-xl px-2 py-2 text-sm outline-none" />
          <input value={form.fat} onChange={e => setForm({...form, fat: e.target.value})}
            placeholder="F" aria-label="Fat" type="number" min="0" inputMode="numeric" className="field min-w-0 rounded-xl px-2 py-2 text-sm outline-none" />
          <button type="submit" disabled={!form.kcal} aria-label="Log manually"
            className="press acc-chip rounded-xl w-10 flex items-center justify-center disabled:opacity-30">
            <ArrowUp size={16} strokeWidth={2.5} />
          </button>
        </div>
      </form>

      </details>
    </Sheet>
  )
}

function SettingsSheet({ open, dark, onTheme, onClose }) {
  const { announce } = useOs()
  const [home, setHome] = useHomeGoals()
  const fileRef = useRef(null)
  const [msg, setMsg] = useState(null)
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState(false)
  const [privateMode, setPrivateMode] = useMoneyPrivacy()
  const [adaptive, setAdaptive] = usePersistentState('afd-whoop-adaptive', true, v => typeof v === 'boolean')

  const onExport = () => {
    try {
      exportData()
      announce('Backup exported')
    } catch (err) { setMsg({ok:false, text:err.message}) }
  }
  const handle = async action => {
    setBusy(true)
    setMsg(null)
    try { await action() }
    catch (err) { setMsg({ok:false, text:err.message || 'Backup unavailable'}) }
    finally { setBusy(false) }
  }
  const onImportFile = e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) handle(async()=>setPlan(await previewBackup(file)))
  }
  const restore = () => handle(async()=>{
    const count = await commitBackup(plan)
    setPlan(null)
    setMsg({ok:true, text:'Restored '+count+' datasets. Reloading…'})
    setTimeout(()=>window.location.reload(), 650)
  })

  return (
    <Sheet open={open} onClose={()=>{ if (!busy) { setPlan(null); setMsg(null); onClose() } }} title={plan ? 'Restore preview' : 'Settings'}>
      {plan ? <section className="day-review">
        <p>{plan.exportedAt ? new Date(plan.exportedAt).toLocaleString() : 'Saved backup'} · {plan.count} changes</p>
        {plan.changes.map(item=><div key={item.key} className="day-line">
          <span>{item.key.replace(/^afd-/,'').replaceAll('-',' ')}<small>{item.status}</small></span>
          <b>{item.before} → {item.after}</b>
        </div>)}
        <p>Confirm to replace the listed datasets on this device and queue them for sync. A checkpoint keeps your previous copy.</p>
        <button className="day-primary" disabled={busy || !plan.count} onClick={restore}>Confirm restore</button>
        <button className="day-line" disabled={busy} onClick={()=>{setPlan(null);setMsg(null)}}>Cancel restore</button>
        {msg && <p role="alert">{msg.text}</p>}
      </section> :
      <div className="space-y-3" style={{ '--acc': 'var(--acc-os)' }}>
        <h3 className="settings-section-title">Account & sync</h3>
        <CloudStatus />
        <p className="text-[13px] t2 leading-relaxed">
          Your data is saved on this device and synced to your account. Export a backup before restoring or changing devices.
        </p>
        <h3 className="settings-section-title">Appearance & navigation</h3>
        <div className="chip rounded-2xl px-4 py-3.5">
          <p className="mono text-[10px] tracking-[0.14em] uppercase t2 font-semibold">Mobile Home</p>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            {[{ id: 'trajectory', label: 'Overview' }, { id: 'classic', label: 'Original' }].map(view => (
              <button key={view.id} type="button" onClick={() => setHome(previous => ({ ...previous, view: view.id }))} aria-pressed={home.view === view.id}
                className={`press rounded-xl py-2 text-[12px] font-semibold ${home.view === view.id ? 'acc-chip' : 'chip t2'}`}>
                {view.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] t3 mt-2">Switch layouts anytime. Your saved data and targets stay the same.</p>
        </div>
        <button className="day-line" role="switch" aria-checked={dark} onClick={onTheme}><span>Dark appearance</span>{dark ? <Moon/> : <Sun/>}</button>
        <button className="day-line" role="switch" aria-checked={privateMode} onClick={()=>setPrivateMode(!privateMode)}><span>Hide balances everywhere</span>{privateMode ? 'On' : 'Off'}</button>
        <Reminders/>
        <h3 className="settings-section-title">Food guidance</h3>
        <button onClick={() => setAdaptive(v => !v)} role="switch" aria-checked={adaptive}
          className="press w-full chip rounded-2xl px-4 py-3.5 flex items-center gap-3 text-left">
          <span className="w-9 h-9 rounded-xl flex items-center justify-center acc-chip"><Target size={16} strokeWidth={2.25} /></span>
          <span className="flex-1">
            <span className="block text-sm font-bold t1">WHOOP comparisons</span>
            <span className="block mono text-[10px] t3 mt-0.5">Compare cycle burn at the same local hour</span>
          </span>
          <span className={`w-10 h-6 rounded-full flex-shrink-0 relative transition-colors ${adaptive ? 'acc-chip' : 'chip'}`} style={{ borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)' }}>
            <span className={`absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full transition-all ${adaptive ? 'left-[18px]' : 'left-1'}`}
              style={{ background: adaptive ? 'var(--acc)' : 'var(--ink-3)' }} />
          </span>
        </button>
        <h3 className="settings-section-title">Data & backup</h3>
        <button onClick={onExport}
          className="press w-full chip rounded-2xl px-4 py-3.5 flex items-center gap-3 text-left">
          <span className="w-9 h-9 rounded-xl flex items-center justify-center acc-chip"><Download size={16} strokeWidth={2.25} /></span>
          <span>
            <span className="block text-sm font-bold t1">Export backup</span>
            <span className="block mono text-[10px] t3 mt-0.5">Download a .json snapshot</span>
          </span>
        </button>
        <button onClick={() => fileRef.current?.click()}
          className="press w-full chip rounded-2xl px-4 py-3.5 flex items-center gap-3 text-left">
          <span className="w-9 h-9 rounded-xl flex items-center justify-center acc-chip"><Upload size={16} strokeWidth={2.25} /></span>
          <span>
            <span className="block text-sm font-bold t1">Restore backup</span>
            <span className="block mono text-[10px] t3 mt-0.5">Import a previously exported file</span>
          </span>
        </button>
        {open && hasCheckpoint() && <button disabled={busy} className="day-line" onClick={()=>handle(async()=>setPlan(await previewCheckpoint()))}>Review previous checkpoint</button>}
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImportFile} aria-label="Backup file" />
        {msg && <p className={`mono text-[11px] ${msg.ok ? 'up' : 'down'}`} role="status">{msg.text}</p>}
      </div>}
    </Sheet>
  )
}

function Island({ onSettings }) {
  const { toast, timer, cancelTimer } = useOs()

  const formatTimer = () => {
    if (!timer) return ''
    const left = timer.remaining ?? 0
    const m = Math.floor(left / 60)
    const s = left % 60
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  return (
    <div className={`island island-shell ${toast ? 'island-live' : ''}`}>
      <div className="island-idle flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="dayline-brand">
            <BrandMark />
            <strong>afd-os</strong>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {timer && (
            <button onClick={cancelTimer} className="os-timer press" aria-label="Cancel rest timer">
              <Timer size={15} aria-hidden="true" />
              {formatTimer()}
            </button>
          )}
          <button className="m-icon" aria-label="Settings" onClick={onSettings}><Settings/></button>
        </div>
      </div>
      <OsNotice toast={toast} className="island-toast" />
    </div>
  )
}

function MobileShell({
  tab,
  idx,
  dark,
  onToggleTheme,
  onOpenSettings,
  onOpenLog,
  onTabChange,
  kbOpen,
  dragging,
  swiping,
  drag,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  trajectoryHome,
}) {
  const { failed, conflicts } = useSaveStatus()
  const [inSession, setInSession] = useState(false)
  const { toast, timer } = useOs()
  const live = tab === 'fitness' && inSession
  const phone = usePhone()
  const dock = useDockMarker(tab, live || kbOpen)
  const integratedHome = tab === 'today' && trajectoryHome
  const ownHeader = integratedHome || live || (phone && !timer && ['finance','food','cash','fitness'].includes(tab))
  useEffect(() => {
    const mode = event => setInSession(Boolean(event.detail))
    window.addEventListener('afd-live-mode', mode)
    return () => window.removeEventListener('afd-live-mode', mode)
  }, [])
  return (
    <>
      {!ownHeader && <header className="app-header">
        <Island onSettings={onOpenSettings}/>
      </header>}
      {ownHeader && toast && !(tab === 'fitness' && toast.text.startsWith('MARKET SYNC ·')) &&
        <OsNotice toast={toast} className="day-toast"/>}
      {Boolean(failed.length || conflicts.length) && <button className="save-alert" onClick={onOpenSettings}>
        <ShieldAlert size={17}/>{failed.length ? 'Changes in memory only · Retry save' : 'Resolve sync conflict'}
      </button>}
      {/* Module carousel */}
      <div className="app-workspace min-h-0 overflow-hidden relative" data-session={live || undefined} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={()=>onTouchEnd(true)}>
        <div className={`carousel ${swiping ? "swipe" : "direct"} ${dragging && drag !== 0 ? 'dragging' : ''}`}
          style={{ transform: `translateX(calc(${-idx * 100}% + ${drag}px))` }}>
          {TABS.map(t => (
            <div key={t.id} data-module={t.id} className={`w-full h-full flex-shrink-0 min-w-0 screen-scroll ${t.id === 'today' ? 'today-screen-scroll' : 'px-5 pt-2 pb-4'}`}
              aria-hidden={t.id !== tab} inert={t.id !== tab ? true : undefined}>
              <div className="boot space-y-4">
                <ModuleScreen active={tab === t.id} tabId={t.id} onTabChange={onTabChange} onOpenLog={onOpenLog} onOpenSettings={onOpenSettings} dark={dark} onToggleTheme={onToggleTheme} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Dock */}
      {!live && <nav className={`app-dock mobile-dock-rail ${kbOpen ? 'hidden' : ''}`} aria-label="Modules">
        <span className="app-rail-brand" aria-hidden="true">A<span>.</span></span>
        <div className="dock dock-track" ref={dock}>
          <span className="dock-marker" aria-hidden="true"/>
          {TABS.map(t => {
            const active = tab === t.id
            const label = t.id === 'today' && trajectoryHome ? 'Home' : t.label
            return (
              <button key={t.id} onClick={() => { if (!active) tactileTap(); onTabChange(t.id) }} aria-label={label} aria-current={active ? 'page' : undefined}
                className="dock-btn">
                <t.Icon size={22} strokeWidth={active ? 2.4 : 2} />
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      </nav>}
    </>
  )
}

function Shell() {
  const [home] = useHomeGoals()
  // Persisted so an iOS PWA reload (e.g. after backgrounding) resumes on the same tab.
  const [tab, setTab] = usePersistentState('afd-tab', 'today', v => TABS.some(t => t.id === v))
  const [logOpen, setLogOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [dark, setDark] = usePersistentState('afd-theme-dark', false, v => typeof v === 'boolean')
  const [standalone] = useState(() =>
    window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true)
  const shellRef = useRef(null)
  const [kbOpen, setKbOpen] = useState(false)
  const [drag, setDrag] = useState(0)
  const [swiping, setSwiping] = useState(false)
  const [dragging, setDragging] = useState(false)
  const touch = useRef(null)
  const ignoreSwipe = useRef(false)

  const idx = TABS.findIndex(t => t.id === tab)

  const shouldIgnoreSwipe = target => {
    if (!(target instanceof Element)) return false
    if (target.closest('input, textarea, select, button, a, [contenteditable="true"], [role="dialog"]')) return true
    // Explicit opt-out marker for known horizontal controls.
    if (target.closest('[data-no-carousel-swipe="true"]')) return true

    // Any horizontally scrollable ancestor should keep the gesture.
    let el = target
    while (el && el !== document.body) {
      const style = window.getComputedStyle(el)
      const scrollable = el.scrollWidth > el.clientWidth + 2
      const allowsX = style.overflowX === 'auto' || style.overflowX === 'scroll'
      if (scrollable && allowsX) return true
      el = el.parentElement
    }
    return false
  }

  const handleTabChange = useCallback((newTabId) => {
    setSwiping(false)
    setTab(newTabId)
  }, [setTab])
  const openSettings = event => {
    event?.currentTarget?.focus({ preventScroll: true })
    setSettingsOpen(true)
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  useEffect(() => {
    const shell = shellRef.current
    const viewport = window.visualViewport
    let frame
    let retry
    let retriesLeft
    const measure = () => {
      frame = undefined
      const layoutHeight = window.innerHeight
      const visibleHeight = viewport?.height ?? layoutHeight
      const offsetTop = viewport?.offsetTop ?? 0
      const editing = isTextEntry(document.activeElement)
      // Folding or resuming can briefly report a viewport too short to hold the shell.
      const usable = Number.isFinite(visibleHeight) && visibleHeight > 0 &&
        Number.isFinite(offsetTop) && offsetTop >= 0 && offsetTop + visibleHeight <= layoutHeight + 1 &&
        (editing || visibleHeight >= layoutHeight / 2)
      const keyboard = usable && editing &&
        layoutHeight - visibleHeight > Math.max(100, layoutHeight * 0.2)
      setKbOpen(keyboard)
      // Fit the visible viewport even when WebKit retains stale fixed-edge geometry.
      shell.style.setProperty('--app-viewport-height', `${usable ? visibleHeight : layoutHeight}px`)
      shell.style.setProperty('--app-viewport-top', `${usable ? offsetTop : 0}px`)
      if (!usable && retriesLeft > 0 && document.visibilityState === 'visible') {
        retriesLeft -= 1
        retry = setTimeout(() => { frame = requestAnimationFrame(measure) }, 100)
      }
    }
    const schedule = () => {
      clearTimeout(retry)
      retriesLeft = 5
      if (frame != null) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') schedule()
    }
    schedule()
    window.addEventListener('resize', schedule)
    window.addEventListener('pageshow', schedule)
    viewport?.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    document.addEventListener('focusin', schedule)
    document.addEventListener('focusout', schedule)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(retry)
      if (frame != null) cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('pageshow', schedule)
      viewport?.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
      document.removeEventListener('focusin', schedule)
      document.removeEventListener('focusout', schedule)
      document.removeEventListener('visibilitychange', onVisible)
      shell.style.removeProperty('--app-viewport-height')
      shell.style.removeProperty('--app-viewport-top')
    }
  }, [])

  // Keyboard navigation between modules
  useEffect(() => {
    const onKey = e => {
      if (logOpen || settingsOpen || document.querySelector('[role="dialog"], [data-session="true"]')) return
      const el = e.target
      if (el instanceof Element && el.closest('[role="dialog"]')) return
      if (el instanceof HTMLElement && (
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        el.isContentEditable
      )) return

      if (e.key === 'ArrowRight' && idx < TABS.length - 1) handleTabChange(TABS[idx + 1].id)
      if (e.key === 'ArrowLeft' && idx > 0) handleTabChange(TABS[idx - 1].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [idx, logOpen, settingsOpen, handleTabChange])

  const onTouchStart = e => {
    const target = e.target
    // Let nested horizontal controls (chips, rails) own the gesture.
    if (shellRef.current?.clientWidth >= 800 || shouldIgnoreSwipe(target)) {
      ignoreSwipe.current = true
      touch.current = null
      setDragging(false)
      setDrag(0)
      return
    }
    ignoreSwipe.current = false
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, locked: null }
    setDragging(true)
  }
  const onTouchMove = e => {
    if (ignoreSwipe.current) return
    if (!touch.current) return
    const dx = e.touches[0].clientX - touch.current.x
    const dy = e.touches[0].clientY - touch.current.y
    if (touch.current.locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      touch.current.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }
    if (touch.current.locked !== 'x') return
    setSwiping(true)
    const atEdge = (idx === 0 && dx > 0) || (idx === TABS.length - 1 && dx < 0)
    setDrag(atEdge ? dx / 3 : dx)
  }
  const onTouchEnd = (cancelled = false) => {
    if (ignoreSwipe.current || cancelled === true) {
      ignoreSwipe.current = false
      touch.current = null
      setDrag(0)
      setDragging(false)
      return
    }
    if (touch.current?.locked === 'x' && Math.abs(drag) > 56) {
      const next = idx + (drag < 0 ? 1 : -1)
      if (next >= 0 && next < TABS.length) setTab(TABS[next].id)
    }
    touch.current = null
    setDrag(0)
    setDragging(false)
  }

  return (
    <div ref={shellRef} onClickCapture={rememberTrigger} data-standalone={standalone ? '' : undefined}
      className={`mobile-app ink-ice w-full mx-auto ${tab === 'today' && home.view === 'trajectory' ? 'trajectory-theme trajectory-shell' : ''}`}>
      <MobileShell
        tab={tab}
        idx={idx}
        dark={dark}
        onToggleTheme={() => setDark(!dark)}
        onOpenSettings={openSettings}
        onOpenLog={() => setLogOpen(true)}
        onTabChange={handleTabChange}
        kbOpen={kbOpen}
        swiping={swiping}
        dragging={dragging}
        drag={drag}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        trajectoryHome={home.view === 'trajectory'}
      />

      <QuickLog open={logOpen} onClose={() => setLogOpen(false)} />
      <SettingsSheet dark={dark} onTheme={()=>setDark(!dark)}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  )
}

export default function App() {
  return (
    <CloudProvider>
      <OsProvider>
        <QuotesProvider>
          <FoodProvider>
            <Shell />
          </FoodProvider>
        </QuotesProvider>
      </OsProvider>
    </CloudProvider>
  )
}
