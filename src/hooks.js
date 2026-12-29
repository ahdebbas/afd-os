import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CLOUD_STATE_EVENT, CLOUD_OWNER, cachedValue, persistRecord, retryDrafts, saveSnapshot, subscribeSaveState, resolveConflict } from './cloudSync'
import { dateKey } from './dates'

export function revealScreenSection(element) {
  const screen = element?.closest('.screen-scroll')
  if (!screen) return
  // Scroll inside the active tab without moving the horizontal carousel.
  const inset = parseFloat(getComputedStyle(screen).scrollPaddingTop) || 12
  screen.scrollTo({ top: screen.scrollTop + element.getBoundingClientRect().top - screen.getBoundingClientRect().top - inset })
  element.focus({ preventScroll: true })
}

// Return a synchronous durability acknowledgement. A failed edit remains
// visible across mounted tabs and is retried from the save status surface.
export function usePersistentState(key, fallback, validate) {
  const [state, setState] = useState(() => cachedValue(key, fallback, validate))
  const latest = useRef(state)
  const settings = useRef({ fallback, validate })
  useEffect(() => { settings.current = { fallback, validate } }, [fallback, validate])
  useEffect(() => {
    const receive = event => {
      if (event.detail?.key !== key) return
      const next = event.detail.present ? event.detail.value : settings.current.fallback
      if (settings.current.validate && !settings.current.validate(next)) return
      latest.current = next
      setState(next)
    }
    const fromOtherTab = event => {
      if (event.key !== key || !localStorage.getItem(CLOUD_OWNER)) return
      receive({ detail: { key, present: event.newValue !== null, value: cachedValue(key, settings.current.fallback, settings.current.validate) } })
    }
    window.addEventListener(CLOUD_STATE_EVENT, receive)
    window.addEventListener('storage', fromOtherTab)
    return () => {
      window.removeEventListener(CLOUD_STATE_EVENT, receive)
      window.removeEventListener('storage', fromOtherTab)
    }
  }, [key])
  const save = useCallback(update => {
    const next = typeof update === 'function' ? update(latest.current) : update
    if (Object.is(latest.current, next) && !saveSnapshot().failed.includes(key)) return true
    latest.current = next
    setState(next)
    return persistRecord(key, next)
  }, [key])
  return [state, save]
}

export function useSaveStatus() {
  const state = useSyncExternalStore(subscribeSaveState, saveSnapshot)
  return { ...state, retry: retryDrafts, resolve: resolveConflict }
}

// One clock serves all mounted views. Date-only subscribers update at midnight.
const clockListeners = new Set()
let tick = new Date()
let timer
function refreshClock() {
  clearTimeout(timer)
  if (document.hidden || !clockListeners.size) return
  tick = new Date()
  clockListeners.forEach(listener=>listener())
  timer = setTimeout(refreshClock,60000 - (+tick % 60000))
}
function subscribeClock(listener) {
  clockListeners.add(listener)
  if (clockListeners.size===1) {
    window.addEventListener('focus',refreshClock)
    window.addEventListener('pageshow',refreshClock)
    document.addEventListener('visibilitychange',refreshClock)
    refreshClock()
  }
  return ()=>{
    clockListeners.delete(listener)
    if (clockListeners.size) return
    clearTimeout(timer)
    window.removeEventListener('focus',refreshClock)
    window.removeEventListener('pageshow',refreshClock)
    document.removeEventListener('visibilitychange',refreshClock)
  }
}
const readClock = ()=>tick
const readDay = ()=>dateKey(tick)
export const useClock = ()=>useSyncExternalStore(subscribeClock,readClock)
export const useToday = ()=>useSyncExternalStore(subscribeClock,readDay)

export function useCurrentDaySelection() {
  const today = useToday()
  const [selection, setSelection] = useState(null)
  const date = selection?.today === today ? selection.date : today
  const setDate = useCallback(date => setSelection({ today, date }), [today])
  return [date, setDate, today]
}
