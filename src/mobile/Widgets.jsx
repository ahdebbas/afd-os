import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Check, Flame, Plus, Scale } from 'lucide-react'
import { useToday, usePersistentState } from '../hooks'
import { useOs } from '../os'
import { useFood } from '../store'
import { isDateKey } from '../dates'
import { Sheet } from '../ui'
import { shiftDay, weightSeries, weightStats, movingAverage } from './trends'

// Stable defaults keep both screens subscribed during the save + notice render.
const EMPTY_WEIGHTS = []
const label = key => new Date(key + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const num = value => Math.round(value).toLocaleString('en-US')

export function Ranges({ value, onChange }) {
  return <div className="m-ranges" role="group" aria-label="Chart range">
    {[7, 30, 90].map(n => <button key={n} aria-pressed={value === n} onClick={() => onChange(n)}>{n}D</button>)}
  </div>
}

export function Chart({ points, money = false }) {
  const id = useId()
  const [focus, setFocus] = useState(null)
  if (points.length < 2) return <p className="m-empty">{money ? 'The chart starts with two daily snapshots of the same holdings.'
    : points.length ? 'Add another day to see a trend.' : 'No weigh-ins in this period.'}</p>
  const values = points.flatMap(p => [p.value, p.raw ?? p.value])
  const low = Math.min(...values), high = Math.max(...values)
  const unit = !money ? 0.1 : high >= 1000000 ? 10000 : high >= 100000 ? 100 : 1
  const pad = Math.max(2 * unit, (high - low) * 0.15)
  const start = Date.parse(points[0].date), end = Date.parse(points.at(-1).date)
  const x = date => 44 + (Date.parse(date) - start) / (end - start) * 286
  const y = value => 10 + (high + pad - value) / (high - low + pad * 2) * 88
  const line = points.map(p => x(p.date) + ',' + y(p.value)).join(' L')
  const fmt = value => {
    if (!money) return value.toFixed(1)
    if (unit === 10000) return (value / 1000000).toFixed(2) + 'M'
    if (unit === 100) return (value / 1000).toFixed(1) + 'K'
    return num(value)
  }
  const ticks = points.length > 4 ? [0, 1/3, 2/3, 1] : [0, 1]
  const index = Math.max(0, Math.min(focus ?? points.length - 1, points.length - 1))
  const point = points[index]
  const tag = p => label(p.date) + ' · ' + (money ? 'USD ' + num(p.value) : p.value.toFixed(1) + ' kg')
  const explore = event => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const at = (event.clientX - bounds.left) * 340 / bounds.width
    setFocus(points.reduce((closest, p, i) => Math.abs(x(p.date) - at) < Math.abs(x(points[closest].date) - at) ? i : closest, 0))
  }
  return <svg viewBox="0 0 340 122" className="m-chart" role="slider" tabIndex={0} aria-label={money ? 'Portfolio history' : 'Weight trend'}
    aria-valuemin={0} aria-valuemax={points.length-1} aria-valuenow={index} aria-valuetext={tag(point)}
    data-no-carousel-swipe="true" style={{ touchAction: 'pan-y' }}
    onPointerDown={explore} onPointerMove={e => { if (e.buttons) explore(e) }}
    onBlur={() => setFocus(null)}
    onKeyDown={e => {
      const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: points.length - 1 }[e.key]
      if (next != null) { e.preventDefault(); e.stopPropagation(); setFocus(Math.max(0, Math.min(next, points.length - 1))) }
    }}>
    <defs><linearGradient id={id} x2="0" y2="100%"><stop stopColor="currentColor" stopOpacity=".24"/><stop offset="1" stopColor="currentColor" stopOpacity=".015"/></linearGradient></defs>
    {[0,1,2,3,4].map(i => <g key={i} transform={'translate(0 '+(10+i*22)+')'}>
      <path d="M44 0H330" stroke="var(--line)" strokeDasharray="4 3"/>
      <text x="39" y="4" textAnchor="end">{fmt(high + pad - i / 4 * (high - low + 2 * pad))}</text>
    </g>)}
    <path d={'M'+line+' L330,98 H44 Z'} fill={'url(#'+id+')'}/>
    <path d={'M'+line} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="2.4"/>
    {points.map(p => p.raw != null && <circle key={p.date} cx={x(p.date)} cy={y(p.raw)} r="2.5" fill="currentColor" opacity=".55"/>)}
    {focus !== null && <g pointerEvents="none">
      <path d={'M'+x(point.date)+' 8v90'} stroke="currentColor" strokeDasharray="3 3"/>
      <circle cx={x(point.date)} cy={y(point.value)} r="4" fill="currentColor"/>
      <rect x="92" y="0" width="178" height="20" rx="7" fill="#0754fa"/>
      <text x="181" y="14" textAnchor="middle" style={{fill:'#fff'}}>{tag(point)}</text>
    </g>}
    <circle cx="330" cy={y(points.at(-1).value)} r="4.4" fill="currentColor" stroke="var(--surface)" strokeWidth="1.5"/>
    {ticks.map((i,j) => <text key={i} x={44+i*286} y="117" textAnchor={!j?'start':j===ticks.length-1?'end':'middle'}>{label(shiftDay(points[0].date, Math.round(i*(end-start)/86400000)))}</text>)}
  </svg>
}

export function Week({ training, today, dates = false }) {
  return <ol className="m-week" aria-label="Training this week">
    {Array.from('MTWTFSS', (letter, i) => {
      const day = shiftDay(training.weekStart, i)
      const done = training.loggedDays.has(day)
      return <li key={day} aria-current={day === today ? 'date' : undefined} aria-label={label(day) + (done ? ', workout logged' : '')}>
        {dates && done && <small>{Number(day.slice(-2))}</small>}
        <span className={done ? 'filled' : ''}>{done ? <Check size={15} strokeWidth={3}/> : dates && Number(day.slice(-2))}</span>{letter}
      </li>
    })}
  </ol>
}

export function WeighIn({ onClose }) {
  const today = useToday()
  const [selected, setDay] = useState(null)
  const day = selected ?? today
  const [weights, setWeights] = usePersistentState('afd-weigh-ins', EMPTY_WEIGHTS, Array.isArray)
  const existing = weights.find(item => item?.date === day)
  const { announce } = useOs()
  const save = event => {
    event.preventDefault()
    const weight = event.currentTarget.elements.weight.valueAsNumber
    if (!isDateKey(day) || day > today || !Number.isFinite(weight) || weight <= 0) return
    setDay(null)
    const saved = setWeights(prev => [...prev.filter(p => p?.date !== day), { date: day, weight }])
    if (saved === false) { announce('Weight pending · Retry in Settings', 'var(--down)'); return }
    announce(weight + ' kg saved', 'var(--acc-fit)', {
      label: 'Undo',
      onClick: () => setWeights(prev => prev.flatMap(item => item?.date !== day || item.weight !== weight
        ? [item] : existing ? [existing] : [])),
    })
    onClose()
  }
  return onClose && createPortal(<Sheet open title="Weigh in" onClose={() => { setDay(null); onClose() }}>
    <form className="m-weigh" onSubmit={save}>
      <label>Date<input required type="date" max={today} value={day} onChange={e => setDay(e.target.value)}/></label>
      <label>Weight (kg)<input key={day} defaultValue={existing?.weight ?? ''} required name="weight" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="kg"/></label>
      <p>One weight per day. Your InBody scans stay separate.</p>
      <button className="m-primary">{existing ? 'Update weight' : 'Save weight'}</button>
      {existing && <button type="button" className="down" onClick={() => {
        if (setWeights(prev => prev.filter(p => p?.date !== day)) === false) return
        announce('Weigh-in removed', 'var(--acc-fit)', {
          label: 'Undo',
          onClick: () => setWeights(prev => prev.some(item => item?.date === day) ? prev : [...prev, existing]),
        })
        setDay(null)
        onClose()
      }}>Remove weigh-in</button>}
    </form>
  </Sheet>, document.body)
}

export function WeightCard({ onWeigh, onProgress, average = false }) {
  const [range, setRange] = useState(30)
  const [weights] = usePersistentState('afd-weigh-ins', EMPTY_WEIGHTS, Array.isArray)
  const today = useToday()
  const series = weightSeries([], weights, today)
  const stats = weightStats(series, today, range)
  const { latest, recent, change } = stats
  return <section className="m-card" aria-label="Body weight">
    <div className="m-row"><h2>{onProgress
      ? <button className="m-weight-link" aria-label="View progress" onClick={onProgress}><Scale/>Body weight <ArrowUpRight/></button>
      : <><Scale/>Body weight</>}</h2><button className="m-link" onClick={onWeigh}><Plus/>Weigh in</button></div>
    <div className="m-row m-wrap">
      <div><strong className="m-value">{latest ? latest.value+' kg' : '—'}</strong>
        {latest && latest.date !== today && <small>Last · {label(latest.date)}</small>}
        {change != null && <small className="m-change">{change < 0 ? '↘' : change > 0 ? '↗' : '→'} {Math.abs(change)} kg</small>}
      </div>
      <Ranges value={range} onChange={setRange}/>
    </div>
    <Chart key={range} points={movingAverage(series).slice(-recent.length || series.length)}/>
    <small>Scale only · Dots show readings, line shows 7-day averages.</small>
    {average && <div className="m-row m-foot">7-day average · {series.filter(p => p.date >= shiftDay(today,-6)).length}/7 days <b>{stats.average == null ? '—' : stats.average.toFixed(1)+' kg'}</b></div>}
  </section>
}

export function Nutrition({ entries, totals, onLog, onOpen, onOpenLabel, goals, summary = false }) {
  const { targets: current } = useFood()
  const targets = goals ?? current
  const logged = entries.length > 0
  const left = targets.kcal - totals.kcal
  const pct = Math.min(100, totals.kcal / targets.kcal * 100)
  return <section className="m-card" aria-label="Nutrition summary">
    {!summary && <div className="m-row"><h2><Flame/>Nutrition</h2>{onLog && <button className="m-link" onClick={onLog}><Plus/>Log meal</button>}</div>}
    <div className="m-nutrition">
      <div className="m-ring" role="progressbar" aria-label="Calorie target progress" aria-valuenow={logged ? Math.round(pct) : undefined} aria-valuetext={logged ? undefined : 'No meals logged'}>
        <svg viewBox="0 0 104 104"><circle cx="52" cy="52" r="46" stroke="var(--track)"/>
          {logged && pct > 0 && <circle cx="52" cy="52" r="46" stroke={left < 0 ? 'var(--down)' : 'var(--acc-os)'} pathLength="100" strokeDasharray={pct+' 100'} strokeLinecap="round"/>}
        </svg><b>{logged ? num(Math.abs(left)) : '—'}</b><span>{logged ? left < 0 ? 'kcal over' : 'kcal left' : 'No meals'}</span>
      </div>
      <div>{['protein','carbs','fat'].map(key => <div className="m-macro" key={key}>
        <div className="m-row"><b>{key}</b><span>{logged ? num(totals[key]) : '—'} / {targets[key]} g</span></div>
        <div className="m-bar"><i style={{ width: Math.min(100, totals[key]/targets[key]*100)+'%' }}/></div>
      </div>)}</div>
    </div>
    {onOpen && <div className="m-row m-foot m-wrap"><span>{logged ? <><b>{num(totals.kcal)}</b> of </> : 'Target '}{num(targets.kcal)} kcal</span>
      <button className="m-link" onClick={onOpen}>{onOpenLabel ?? (onLog ? 'View food log' : '7-day trend')}<ArrowUpRight/></button>
    </div>}
  </section>
}
