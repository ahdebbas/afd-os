import { useEffect } from 'react'
import { usePersistentState } from '../hooks'

const DEFAULTS = { evening:true, bills:true, weekly:true, quiet:'21:30' }
// eslint-disable-next-line react-refresh/only-export-components
export function useReminders() {
  return usePersistentState('afd-reminders', DEFAULTS, value=>value && typeof value.quiet==='string')
}
export function Reminders() {
  const [prefs, setPrefs] = useReminders()
  return <details className="day-review">
    <summary>In-app reminders</summary>
    {Object.entries({evening:'Evening food review', bills:'Bills due tomorrow', weekly:'Sunday review'}).map(([key,label]) =>
      <button key={key} className="day-line" role="switch" aria-checked={prefs[key]} onClick={()=>setPrefs(p=>({...p,[key]:!p[key]}))}>
        <span>{label}</span>{prefs[key] ? 'On' : 'Off'}
      </button>)}
    <label className="day-line">Quiet hours from<input type="time" value={prefs.quiet} onChange={e=>{if(e.target.value)setPrefs({...prefs,quiet:e.target.value})}}/></label>
    <p>Home reminders pause until 7 am and during a workout. Uses local time. No push notifications.</p>
  </details>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMoneyPrivacy() {
  const [hidden, save] = usePersistentState('afd-hide-home-money',false,v=>typeof v==='boolean')
  const [legacy, setLegacy] = usePersistentState('afd-hide-investments',false,v=>typeof v==='boolean')
  useEffect(()=>{
    if (legacy && save(true)) setLegacy(false)
  }, [legacy, setLegacy, save])
  return [hidden || legacy, save]
}
