import { useState } from 'react'
import { Check, ChevronRight, CircleDashed, Dumbbell, Scale, Target, UtensilsCrossed, Wallet } from 'lucide-react'
import { shiftDay, weightSeries } from './trends'
import { compareLifts, foodWeek, isComplete } from './day'
import { Coverage } from './FoodReview'
import { useFood } from '../store'
import { gymLabel } from '../workoutRotation'
import { confirmedSets, workingSets } from '../workoutSession'
import { formatUsd } from '../currency'

const dayText = date => new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short', day:'numeric'})
const avg = points => points.length ? (points.reduce((s,p)=>s+p.value,0)/points.length).toFixed(1)+' kg' : 'No readings'

export function Evidence({ sessions, weights, today, onNavigate }) {
  const matches = compareLifts(sessions,today)
  const scale = weightSeries([], weights, today)
  const start = shiftDay(today,-29)
  const first = scale.filter(p=>p.date >= start && p.date <= shiftDay(start,6))
  const last = scale.filter(p=>p.date >= shiftDay(today,-6))
  const lifts = new Set(matches.map(m=>m.exercise))
  return <div className="day-review">
    <h2>Did strength hold as weight changed?</h2>
    <p>{dayText(start)} – {dayText(today)} · First and last seven days</p>
    <button className="day-line" onClick={()=>onNavigate('fitness','progress')}><Scale/><span>Scale averages<small>{first.length} and {last.length} readings</small></span>
      <b>{avg(first)} → {avg(last)}</b></button>
    {matches.slice(0,5).map(({exercise, station, convention, programId, reps, first, last, dates},i)=>
      <button key={i} className="day-line" onClick={()=>onNavigate('fitness','history')}><Dumbbell/>
        <span>{exercise}<small>{gymLabel(programId)} · {station || 'Default setup'} · {convention} · {dates.length} days</small>
          <small>{dayText(dates[0])} – {dayText(dates.at(-1))}</small></span><b>{first} → {last} kg<small>{reps} reps</small></b>
      </button>)}
    <p>{lifts.size ? 'Showing the best confirmed set on each matched day at the same rep count. These comparisons cover '+lifts.size+' movement'+(lifts.size===1?'':'s')+'.' : 'There are no comparable set pairs in this window.'} This comparison cannot establish cause.</p>
    <h2>Which gap matters?</h2>
    <p>{!lifts.size ? 'Log the same movement, equipment, units and reps on two different days. Old plans do not count as completed sets.'
      : Math.min(first.length,last.length)<3 ? 'Too few scale entries to compare averages reliably. Keep weighing in on comparable days.'
      : lifts.size===1 ? 'More weigh-ins cannot tell us about other lifts. A second movement with comparable sets would broaden the answer.'
      : 'Different machines and rep counts are excluded. Load changes alone cannot establish overall strength.'}</p>
    <button className="day-primary" onClick={()=>onNavigate('fitness','history')}>Review training history</button>
  </div>
}

export function WeeklyReview({ training, sessions, weights, navigate, open, payments, hidden }) {
  const [replay, setReplay] = useState(false)
  const {logs,coverage} = useFood()
  const end = shiftDay(training.weekStart,-1)
  const start = shiftDay(end,-6)
  const week = foodWeek(end,logs,coverage)
  const logged = sessions.filter(s=>s.date>=start && s.date<=end)
  const trainingDays = new Set(logged.map(s=>s.date)).size
  const measured = logged.filter(s=>confirmedSets(s).length)
  const scale = weightSeries([], weights, end).filter(p=>p.date>=start)
  if (replay) return <Coverage replay end={end} onDay={day=>navigate('food',{day})}/>
  return <div className="day-review">
    <p>{dayText(start)} – {dayText(end)} · Last full week</p>
    <h2>{trainingDays} training {trainingDays === 1 ? 'day' : 'days'}</h2>
    <button className="day-line" onClick={()=>navigate('fitness','history')}><Dumbbell/><span>Confirmed sets<small>{measured.length} of {logged.length} {logged.length === 1 ? 'session' : 'sessions'} with sets</small></span>
      {measured.length ? workingSets(logged).length : '—'}</button>
    <button className="day-line" onClick={()=>navigate('food',{day:end})}><UtensilsCrossed/><span>Food coverage<small>{week.complete.length ? week.average('kcal')+' kcal on average' : 'Awaiting a complete day'}</small></span>{week.complete.length} / 7</button>
    <button className="day-line" onClick={()=>navigate('fitness','progress')}><Scale/><span>Scale average<small>{scale.length} measurements</small></span>{avg(scale)}</button>
    {!hidden && <button className="day-line" onClick={()=>navigate('cash','schedule')}><Wallet/><span>Recorded payments<small>{payments.length} during this week</small></span>{payments.length ? formatUsd(payments.reduce((s,p)=>s+p.amount,0)) : '—'}</button>}
    {week.complete.length<7 && <p>Missing or partial days are left out of nutrition averages.</p>}
    <button className="day-line" onClick={()=>setReplay(true)}><Target/><span>Replay a calorie goal</span><ChevronRight/></button>
    <button className="day-line" onClick={()=>open('evidence')}><CircleDashed/><span>Compare strength and weight</span><ChevronRight/></button>
    <button className="day-primary" onClick={()=>open('settings')}>Review targets</button>
  </div>
}

export function CloseDay({ today, trained, navigate, close }) {
  const { entries, totals, coverage, toggleComplete } = useFood()
  const closed = isComplete(entries,coverage[today])
  return <div className="day-review">
    <button className="day-line" onClick={()=>navigate('food','journal')}><UtensilsCrossed/><span>Intake so far</span>{entries.length ? totals.kcal+' kcal' : 'No entries'}</button>
    <button className="day-line" onClick={()=>navigate('fitness','workout')}><Dumbbell/><span>Training today</span>{trained?'Logged':'No session'}</button>
    {entries.length ? <><h2>{closed?'Food log complete':'Is your food log complete?'}</h2>
      <button className="day-primary" onClick={()=>{toggleComplete(today); close()}}><Check/>{closed?'Reopen food log':'Yes, mark complete'}</button>
      {!closed && <button className="day-line" onClick={close}>Leave it partial</button>}</> :
      <button className="day-primary" onClick={()=>navigate('food')}>Log a meal</button>}
    <p>Only complete days enter your average. Editing a meal reopens the day.</p>
  </div>
}
