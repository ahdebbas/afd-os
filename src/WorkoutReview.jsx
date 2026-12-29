import LiftChart from './LiftChart'
import { useState } from 'react'
import { Activity, CalendarDays, CircleCheck, Dumbbell, Flag, History, MapPin, Trophy } from 'lucide-react'
import { buildMonthlyWorkoutRecap } from './monthlyWorkoutRecap'
import { Back, Line } from './WorkoutKit'
import { ScaleCount } from './WorkoutBody'
import { shiftDay } from './mobile/trends'
import { bestSet, comparable, confirmedSets, forMove, formatClock, matchingHistory, personalRecords, prescription, progressEvidence, setupKey, volume, workingSets } from './workoutSession'
import { gymLabel } from './workoutRotation'

const gym = session => gymLabel(session.programId)
const shift = (day, offset) => shiftDay(day, Math.min(0,offset))
const setLabel = set => (set.kg === 0 ? 'Bodyweight' : set.kg+' kg')+' × '+set.reps
const values = sets => sets.map(s => s.kg+' × '+s.reps).join('  ·  ')
const dayString = date => new Date(date+'T12:00:00').toLocaleDateString('en-US',{ month:'short', day:'numeric', year:'numeric' })

export function SessionList({ sessions, navigate }) {
  return sessions.length ? sessions.map((s,i) =>
    <Line icon={Dumbbell} key={s.id ?? i} onClick={() => navigate('recap',{session:s})} value={dayString(s.date)}
      title={s.name} sub={gym(s)+' · '+(s.completionOnly ? 'Completed' : Array.isArray(s.sets) ? confirmedSets(s).length+' sets' : 'Legacy log')}/>) :
    <p className="ft-note">No sessions recorded yet.</p>
}

function Lift({ move, programId, sessions, navigate }) {
  const results = matchingHistory(sessions,programId,move, { allRanges:true })
  const best = bestSet(results.flatMap(session => session.sets))
  const { ready, repeated, optional } = progressEvidence(matchingHistory(sessions,programId,move),move)
  const target = prescription(move)
  return <>
    <p>{gym({programId})} · {move.station || 'Default setup'} · {move.convention}</p>
    {best ? <><h1>{setLabel(best)}</h1><p>Best confirmed working set · heaviest load, then most reps</p></> :
      <p className="ft-note">{!comparable(move) ? 'Add a station and load convention to compare future sets.' : 'No confirmed sets for this setup yet.'}</p>}
    {!!results.length && <div className="ft-card">
      <LiftChart key={setupKey(programId, move)} history={results}/>
      {results.map(s => <Line key={s.id} icon={CalendarDays} title={dayString(s.date)} sub={values(s.sets)} value={s.sets.length+' sets'}/>)}
    </div>}
    <Line icon={MapPin} title="Compare stations" onClick={() => navigate('station',{move,programId})}/>
    {target && <>
      <h2>{ready ? 'Upper target reached' : 'Progression rule'}</h2>
      <p className="ft-note">{move.slotId ? (ready ? (optional ? "Optional increase · RIR missing" : "Try the smallest available increment") : "Build reps at the same load until all sets reach the upper limit with reserve.") : ready
        ? 'All '+target.count+' sets reached '+target.max+' reps at one load with form confirmed. Review a possible increase in your next plan.'
        : 'An increase needs '+target.count+' sets of at least '+target.max+' reps at the same load, with good form confirmed. Your planned load stays unchanged.'}</p>
    </>}
    {repeated && <p className="ft-note">Three identical sessions. Check equipment setup, effort and range before changing the plan.</p>}
  </>
}

function StationList({ move, sessions, navigate }) {
  const stations = new Map()
  for (const s of sessions) for (const set of forMove(s,move)) {
    if (!s.programId || !comparable(set)) continue
    const key = setupKey(s.programId,set)
    if (!stations.has(key)) stations.set(key, {
      programId:s.programId, move:s.exercises?.find(e => e.name === set.exercise) ?? { ...set, name:set.exercise }, sets:[], dates:new Set(),
    })
    const summary = stations.get(key)
    summary.sets.push(set)
    summary.dates.add(s.date)
  }
  return <>
    <h2>{move.name}</h2>
    <div className="ft-card">
      {[...stations.entries()].map(([key, group]) =>
        <Line key={key} icon={MapPin} title={gym(group)+' · '+(group.move.station || 'Default setup')} value={setLabel(bestSet(group.sets))}
          sub={group.move.convention+' · '+group.dates.size+' logged days'} onClick={() => navigate('lift',group)}/>)}
      {!stations.size && <p>No recorded setups for this exercise yet.</p>}
    </div>
    <p className="ft-note">A different station starts without a load. Legacy loads without a verified setup are excluded.</p>
  </>
}

function SessionSummary({ session, sessions, navigate, undo, returnToWorkout, removeMissed }) {
  const logged = confirmedSets(session)
  const moves = session.exercises ?? Object.keys(session.weights ?? {}).map(name => ({name}))
  const records = personalRecords(session,sessions)
  return <>
    <div className="ft-hero"><CircleCheck/><h1>{session.name}</h1>
      <p>{gym(session)} · {dayString(session.date)}</p>
      <p>{session.completionOnly ? 'Completed · No sets recorded' : Array.isArray(session.sets) ? logged.length+(logged.length===1?' working set':' working sets') : 'Legacy session'}
        {session.duration != null && ' · '+formatClock(session.duration)}</p>
    </div>
    {records.length > 0 && <div className="ft-card">
      <h2>{records.length === 1 ? 'New personal best' : records.length+' personal bests'}</h2>
      {records.map(({move,current,previous}) => {
        const reps = current.reps - previous.reps
        const gain = current.kg > previous.kg ? Number((current.kg-previous.kg).toFixed(2))+' kg' : reps+(reps === 1 ? ' rep' : ' reps')
        return <Line key={move.name} title={move.name} icon={Trophy}
          sub={setLabel(previous)+' → '+setLabel(current)} value={<span className="ft-gain">+{gain}</span>}
          onClick={() => navigate('lift',{move,programId:session.programId})}/>
      })}
    </div>}
    {session.extras?.map(s=><p className="ft-note" key={s.id}>{s.type} · {s.exercise} · {setLabel(s)}</p>)}
    {!Array.isArray(session.sets) && <p className="ft-note">These saved loads have no confirmed rep counts. They stay out of volume and record calculations.</p>}
    {session.completionOnly && <button className="ft-soft" onClick={removeMissed}>Undo workout log</button>}
    {moves.length > 0 && <div className="ft-card">
      {moves.map((move,i) => {
        const sets = forMove(session,move)
        const weight = session.weights?.[move.name]
        return <Line key={i} title={move.name}
          sub={sets.length ? values(sets) + ' · '+(move.station || 'No station')+' · '+move.convention :
            weight == null ? 'No recorded load' : weight+' kg · Saved load'}
          value={sets.length ? sets.length+(sets.length===1?' set':' sets') : null}
          onClick={sets.length ? () => navigate('lift',{move,programId:session.programId}) : null}/>
      })}
    </div>}
    <Line icon={Activity} title="Training volume" onClick={() => navigate('volume',{date:session.date})}/>
    <Line icon={History} title="Workout history" onClick={() => navigate('history')}/>
    <button className="ft-primary" onClick={returnToWorkout}>Back to workout</button>
    {undo && <button className="ft-soft" onClick={undo}>Undo finish · Resume workout</button>}
  </>
}

function Monthly({ sessions, today, goals, inbody, navigate }) {
  const now = new Date(today+'T12:00:00')
  const recap = buildMonthlyWorkoutRecap({ sessions, inbody, weeklyTarget: goals.weeklyWorkouts, now })
  const month = sessions.filter(s => s.date.slice(0,7) === today.slice(0,7))
  return <>
    <p>{recap.monthLabel} · Through {dayString(today)}</p>
    <h1>{new Set(month.map(s => s.date)).size} training days</h1>
    <div className="ft-card">
      {[...new Set(['Doha','Beirut',...month.map(gym)])].map(g => <Line key={g} icon={MapPin} title={g} value={month.filter(s => gym(s) === g).length+' sessions'}/>)}
      <ScaleCount today={today} onClick={() => navigate('progress')}/>
      <Line icon={Activity} title="Working sets" value={workingSets(month).length}/>
      <Line icon={CalendarDays} title="Compare scans" onClick={() => navigate('scans')}/>
    </div>
    {recap.splitBreakdown.length > 0 && <div className="ft-card">
      {recap.splitBreakdown.map(d => <Line key={d.name} title={d.name} value={d.count+'×'}/>)}
    </div>}
    <Line icon={History} title="Workout history" onClick={() => navigate('history')}/>
  </>
}

function Volume({ date, today, sessions, navigate }) {
  const [offset,setOffset] = useState(0)
  const day = new Date(date+'T12:00:00')
  const from = shift(date, -((day.getDay()+6)%7)+offset*7)
  const to = shiftDay(from,6)
  const week = sessions.filter(s => s.date >= from && s.date <= to)
  const rows = volume(week)
  const total = rows.reduce((a, [,n]) => a+n, 0)
  return <>
    <div className="ft-between">
      <button onClick={() => setOffset(n => n-1)}>Previous</button>
      <button disabled={to >= today} onClick={() => setOffset(n => n+1)}>Next week</button>
    </div>
    <p>{dayString(from)} – {dayString(to)} · {week.length} sessions</p>
    <h1>{total} working sets</h1>
    <div className="ft-card">
      {rows.map(([group,count]) => <div key={group}>
        <div className="ft-between"><b>{group}</b><strong>{count}</strong></div>
        <div className="m-bar"><i style={{width:count/rows[0][1]*100+'%'}}/></div>
      </div>)}
      <p className="ft-note">Each confirmed working set contributes to one primary group. Legacy logs have no verified set count.</p>
    </div>
    <SessionList sessions={week} navigate={navigate}/>
  </>
}

export default function WorkoutReview({ page, today, sessions, navigate, back, training, ...props }) {
  const title = { history:'Workout history', recap:'Session summary', volume:'Working sets', month:'Monthly report', lift:props.move?.name, station:'Compare stations' }
  return <>
    <Back onClick={back}>{title[page]}</Back>
    {page === 'history' && <>
      {!sessions.length && <p className="ft-note">No sessions recorded yet.</p>}
      {Object.entries(Object.groupBy(sessions,s => s.date.slice(0,7))).map(([month,logs]) =>
        <section key={month} className="ft-card">
          <h3>{new Date(month+'-01T12:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h3>
          <SessionList sessions={logs} navigate={navigate}/>
        </section>)}
      <Line icon={Activity} title="Weekly volume" value={training.workingSets + (training.workingSets === 1 ? ' set' : ' sets')} onClick={() => navigate('volume')}/>
      <Line icon={Flag} title="Monthly report" onClick={() => navigate('month')}/>
    </>}
    {page === 'recap' && <SessionSummary {...props} sessions={sessions} navigate={navigate}/>}
    {page === 'volume' && <Volume date={props.date ?? today} today={today} sessions={sessions} navigate={navigate}/>}
    {page === 'month' && <Monthly {...props} today={today} sessions={sessions} navigate={navigate}/>}
    {page === 'lift' && <Lift {...props} sessions={sessions} navigate={navigate}/>}
    {page === 'station' && <StationList {...props} sessions={sessions} navigate={navigate}/>}
  </>
}
