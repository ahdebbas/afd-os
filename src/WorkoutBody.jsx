import { useState } from 'react'
import { Activity, CalendarDays, History, Plus, Scale } from 'lucide-react'
import { isDateKey } from './dates'
import { usePersistentState } from './hooks'
import { useInbodyReadings } from './useInbodyReadings'
import ScanHistory from './ScanHistory'
import { Week, WeightCard } from './mobile/Widgets'
import { Back, Line } from './WorkoutKit'
import { decimal, scanDelta, scanMetrics, scanValue } from './workoutSession'

const short = date => date && new Date(date+'T12:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'})
const format = (key, value, delta = false) => {
  if (value == null) return '—'
  const unit = key === 'fatPct' ? delta ? ' pt' : '%' : ' kg'
  return (delta && value > 0 ? '+' : '') + value + unit
}
const validScans = (items, today) => items.filter(item => isDateKey(item?.date) && item.date <= today)
  .sort((a,b) => a.date.localeCompare(b.date))
const empty = []

export function ScaleCount({ today, onClick }) {
  const [weights] = usePersistentState('afd-weigh-ins', empty, Array.isArray)
  const counted = new Set(weights.filter(w => w?.date?.slice(0,7) === today.slice(0,7) &&
    w.date <= today && isDateKey(w.date) && scanValue(w,'weight') != null).map(w => w.date))
  return <Line icon={Scale} title="Scale entries" value={counted.size+' / '+Number(today.slice(-2))} onClick={onClick}/>
}

function Comparison({ first, last }) {
  if (!last) return <p className="ft-note">Add a scan to see body composition here.</p>
  return <table className="ft-scans">
    <thead><tr><th>Scan</th><th>{first ? short(first.date) : '—'}</th><th>{short(last.date)}</th><th>Change</th></tr></thead>
    <tbody>{scanMetrics.map(([key, label]) => <tr key={key}>
      <th>{label}</th>
      <td>{format(key,scanValue(first,key))}</td><td><b>{format(key,scanValue(last,key))}</b></td>
      <td>{format(key,scanDelta(first,last,key),true)}</td>
    </tr>)}</tbody>
  </table>
}

export function InbodyEditor({ today, close }) {
  const [all, save] = useInbodyReadings()
  const [date, setDate] = useState(today)
  const [preview, setPreview] = useState(null)
  const [error, warn] = useState('')
  const existing = all.find(i => i?.date === date)
  const previous = validScans(all, date).filter(item => item.date < date).at(-1)
  const review = event => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    if (!isDateKey(date) || date > today) return warn('Choose a past date or today.')
    const scan = { ...existing, date }
    for (const [key] of scanMetrics) {
      const text = values.get(key).trim()
      scan[key] = text ? decimal(text) : null
    }
    if (!scanValue(scan, 'weight') || scan.weight > 500) return warn('Enter a weight greater than 0 and up to 500 kg.')
    for (const [key,label] of scanMetrics) {
      if (scan[key] != null && scanValue(scan,key) == null)
        return warn('Check '+label.toLowerCase()+'. Use a positive value within '+(key === 'fatPct' ? 'the 0–100% range.' : 'the recorded weight.'))
    }
    if (scan.smm && scan.fatMass && scan.smm + scan.fatMass > scan.weight + .1)
      return warn('Muscle and fat together exceed the recorded weight.')
    warn('')
    setPreview(scan)
  }
  const commit = () => {
    const now = new Date().toISOString()
    const entry = { ...preview, updatedAt: now }
    if (existing) {
      const { revisions = [], ...prior } = existing
      entry.revisions = [...revisions, prior]
    }
    if (save(items => [...items.filter(item => item.date !== date), entry].sort((a,b) => a.date.localeCompare(b.date)))) close()
    else warn('Save pending. Retry from the save alert.')
  }
  return <>
    <form className="ft-form" onSubmit={review} hidden={!!preview}>
      <label>Scan date<input type="date" required max={today} value={date} onChange={e => setDate(e.target.value)}/></label>
      {existing && <p className="ft-note">Editing the scan on {date}. The old reading will remain in revision history.</p>}
      <div key={date} className="ft-pair">
        {[...scanMetrics].reverse().map(([key,label]) => <label key={key}>{label} · {key === 'fatPct' ? '%' : 'kg'}
          <input name={key} inputMode="decimal" required={key === 'weight'} defaultValue={existing?.[key] ?? ''} placeholder={key !== 'weight' ? 'Optional' : 'kg'}/>
        </label>)}
      </div>
      <p>Only weight is required. Leave any unmeasured fields blank.</p>
      <button className="ft-primary">Preview scan</button>
    </form>
    {preview && <>
      <h2>Scan preview</h2>
      <Comparison first={existing ?? previous} last={preview}/>
      {scanMetrics.some(([key]) => preview[key] == null) && <p className="ft-note">Missing measurements stay empty. Their change is unavailable.</p>}
      <button className="ft-primary" onClick={commit}>{existing ? 'Confirm correction' : 'Save scan'}</button>
      <button className="ft-soft" onClick={() => setPreview(null)}>Edit reading</button>
    </>}
    {error && <p role="alert">{error}</p>}
  </>
}

const chartMetrics = [['fatPct','Body fat'],['smm','Muscle'],['fatMass','Fat mass'],['weight','Scan weight']]
const dated = date => short(date)+', '+date.slice(0,4)

export function WorkoutBody({ page, navigate, open, today, goals, training, back }) {
  const [inbody] = useInbodyReadings()
  const scans = validScans(inbody, today)
  const details = page === 'scans'
  const [compare,setCompare] = useState(false)
  const [reveal,setReveal] = useState(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [metric,setMetric] = useState('fatPct')
  const last = scans.find(s => s.date === to) ?? scans.at(-1)
  const candidates = scans.filter(s => s.date < last?.date)
  const first = candidates.find(s => s.date === from) ?? candidates.at(-1)
  const value = scanValue(last,metric)
  const change = scanDelta(first,last,metric)
  const pick = date => {
    if (date < last.date) setFrom(date)
    else {
      setFrom(date === last.date ? '' : last.date)
      setTo(date)
    }
  }
  const incomplete = scans.filter(s => scanMetrics.some(([key]) => scanValue(s,key) == null))
  const chart = <>
    <div className="ft-between">
      {details ? <Back onClick={back}>InBody</Back> : <h2>InBody</h2>}
      {!details && scans.length > 1 && <button className="scan-compare" aria-expanded={compare}
        onClick={() => setCompare(!compare)}>Compare {compare ? '⌃' : '⌄'}</button>}
    </div>
    {(details || compare) && last && <div className="ft-form ft-pair">
      <label>Compare from<select value={first?.date ?? ''} disabled={!first} onChange={e => {
        setFrom(e.target.value); setReveal({date:e.target.value})
      }}>
        {!first && <option value="">—</option>}
        {candidates.map(s => <option key={s.date}>{s.date}</option>)}
      </select></label>
      <label>To<select value={last.date} onChange={e => {
        setTo(e.target.value); setReveal({date:e.target.value})
        if (from >= e.target.value) setFrom('')
      }}>
        {scans.map(s => <option key={s.date}>{s.date}</option>)}
      </select></label>
    </div>}
    <div className="ft-card scan-card" data-blue={metric === 'smm' || metric === 'weight'}>
      {last ? <>
        <div aria-live="polite">
          <div className="scan-caption">{chartMetrics.find(([key]) => key === metric)[1]} · {dated(last.date)}</div>
          <div className="scan-result">
            <strong>{value ?? '—'}{value != null && <span>{metric === 'fatPct' ? '%' : ' kg'}</span>}</strong>
            <div>{change != null && format(metric,change,true).replace(' pt',' points')}
              <small>{value == null ? 'Not measured' : !first ? 'First scan' : change == null ? 'No previous value' :
                format(metric,scanValue(first,metric))+' on '+(first.date.slice(0,4)===last.date.slice(0,4) ? short(first.date) : dated(first.date))}</small>
            </div>
          </div>
        </div>
        <ScanHistory {...{scans,metric,first,last,reveal}} goal={goals.fatPct} onPick={pick}/>
        {chartMetrics.map(([key,label]) => <button className="scan-row" key={key} aria-pressed={key===metric} onClick={() => setMetric(key)}>
          <span>{label}</span><b>{format(key,scanValue(last,key))}</b><small>{format(key,scanDelta(first,last,key),true)}</small>
        </button>)}
      </> : <p className="ft-note">Add a scan to see body composition here.</p>}
      {!details && <div className="ft-between">
        <button className="ft-text" onClick={() => open('inbody')}><Plus size={16}/>InBody</button>
        <button onClick={() => navigate('scans')}>Open</button>
      </div>}
    </div>
  </>
  if (details) return <>
    {chart}
    {last && <div className="ft-card"><Comparison first={first} last={last}/></div>}
    <p className="ft-note">Scan weights and daily scale entries stay separate. Change is calculated only for values present in both scans.</p>
    <button className="ft-primary" onClick={() => open('inbody')}>Add InBody scan</button>
    {!!scans.length && <>
      <details className="ft-card">
        <summary>Missing measurements · {incomplete.length}</summary>
        {incomplete.length ? incomplete.map(s => <Line title={s.date} sub={scanMetrics.filter(([key]) => scanValue(s,key) == null).map(([,label]) => label).join(', ')} key={s.date}/>) : <p>All scans complete.</p>}
      </details>
      <details className="ft-card">
        <summary>Measurement history</summary>
        {[...scans].reverse().map(scan => <Line key={scan.date} title={scan.date} value={format(metric,scanValue(scan,metric))}/>)}
      </details>
      {!!last?.revisions?.length && <details className="ft-card"><summary>Revision history · {last.date}</summary>
        {last.revisions.map((scan,i) => <div key={i}><h3>Revision {i+1}</h3><Comparison first={scan} last={last}/></div>)}
      </details>}
    </>}
  </>

  return <>
    {chart}
    <WeightCard onWeigh={() => open('weigh')} average/>
    <div className="ft-card">
      <div className="ft-between"><h2>Training this week</h2><button onClick={() => navigate('history')}>History</button></div>
      <Week training={training} today={today}/>
      <Line icon={History} title="Workout history" value={training.current+' / '+training.target} onClick={() => navigate('history')}/>
      <Line icon={Activity} title="Weekly volume" value={training.workingSets + (training.workingSets === 1 ? " set" : " sets")} onClick={() => navigate('volume')}/>
      <Line icon={CalendarDays} title="Monthly report" onClick={() => navigate('month')}/>
    </div>
  </>
}
