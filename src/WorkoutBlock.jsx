import { useState } from 'react'
import { weeklyTrainingGoal } from './homeInsights'
import { distribution } from './workoutVolume'

export default function Block({sessions,today,plan}) {
  const [weekly,setWeekly] = useState(false)
  const logs = sessions.filter(s=>s.templateVersion===5 && s.date<=today).sort((a,b)=>a.date.localeCompare(b.date))
  const n = logs.length
  const week = Math.min(8,1+Math.floor(n/4))
  const {weekStart} = weeklyTrainingGoal(logs,4,new Date(today+'T12:00:00'))
  const calendar = logs.filter(s=>s.date>=weekStart)
  const start = Math.max(0,Math.floor((n-1)/4)*4)
  const group = weekly ? calendar : logs.slice(start)
  const {rows,total} = distribution(group)
  const previous = distribution(logs.slice(Math.max(0,start-4),start))
  return <details className="ft-card ft-block text-sm">
    <summary className="cursor-pointer">Program · Week {week}/8 · {n}/32 sessions</summary>
    <h2 className="mt-3">Hypertrophy — Upper Chest, Delts &amp; Glutes</h2>
    <p>Day {plan.rotationDay+1} · {plan.name} · {plan.duration}</p>
    <p className="ft-note">{plan.focus} · {week===1?'2–3':'1–2'} RIR</p>
    {(week===4 || n===16 || week===8) && <p className="my-2">{week===8?'Week 8 program review · Compare loads and reps with week one and review priority volume.':'Week 4 review · Check recovery, shoulder and back comfort, and changes in performance.'}</p>}
    <div className="ft-cities"><div role="group">{['Rotation','Calendar week'].map((label,i)=>
      <button key={label} aria-pressed={weekly===!!i} onClick={()=>setWeekly(!!i)}>{label}</button>)}</div></div>
    <p>{total}/82 working sets · {Math.min(100,Math.round(total/82*100))}% · {group.length} sessions</p>
    <p className="ft-note">Primary sets · days trained · secondary sets{!weekly && start>0 && ' · previous rotation'}</p>
    {rows.map(({name,count,target,priority,frequency,secondary},i)=>
      <div key={name} className="mt-2">
        <div className="flex justify-between"><span className={priority?'font-bold text-blue-500':''}>{name}</span>
          <span>{count}/{target} · {frequency}d · {secondary}{!weekly && start>0 && ' · '+previous.rows[i].count}</span></div>
        <progress className="w-full h-1.5 accent-blue-500" max={target} value={count}/>
      </div>)}
  </details>
}
