import { useEffect, useMemo, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { sessionIdx } from '../../data'
import { useWorkoutPrograms } from '../../useWorkoutPrograms'
import { useInbodyReadings } from '../../useInbodyReadings'
import { nextProgramWorkoutIdx, sessionProgramId } from '../../workoutPrograms'
import WorkoutGymSelector from '../../WorkoutGymSelector'
import WorkoutExerciseName from '../../WorkoutExerciseName'
import WorkoutProgramGuide from '../../WorkoutProgramGuide'
import WorkoutFocus from '../../WorkoutFocus'
import { useWorkoutExercises, useWorkoutProgress, useWorkoutSwaps } from '../../useWorkoutExercises'
import { checkedExercises, exerciseId, withWeight, workingWeight, workoutProgressKey, workoutSnapshot } from '../../workoutHistory'
import { useClock, usePersistentState } from '../../hooks'
import { useHomeGoals } from '../../useHomeGoals'
import { bodyFatGoal, daylineWorkout, weeklyTrainingGoal } from '../../homeInsights'
import { dateKey } from '../../dates'
import { useFood } from '../../store'
import { useOs } from '../../os'
import { connectWhoop, fetchWhoopCycles, WHOOP_POLL_MS } from '../../whoop'
import { isNativeApp } from '../../platform'
import { Card, Segmented, Button, Badge, Ring, LineChart, NumberFlow, Stat } from '../primitives'

const METRICS = [
  { key: 'weight', label: 'Weight', unit: 'kg' },
  { key: 'smm', label: 'Muscle', unit: 'kg' },
  { key: 'fatMass', label: 'Fat mass', unit: 'kg' },
  { key: 'fatPct', label: 'Body fat', unit: '%' },
]

function WeightCell({ weight, onCommit }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const ref = useRef(null)
  useEffect(() => { if (editing) { ref.current?.focus(); ref.current?.select() } }, [editing])
  const commit = () => { setEditing(false); const n = parseFloat(draft); onCommit(Number.isFinite(n) && n > 0 ? n : null) }
  if (editing) {
    return <input ref={ref} value={draft} type="number" inputMode="decimal" step="2.5"
      onChange={e => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false) }}
      className="d-input d-num text-center" style={{ width: 78, height: 30 }} aria-label="Weight kg" />
  }
  return (
    <button onClick={() => { setDraft(weight != null ? String(weight) : ''); setEditing(true) }}
      className="d-num text-[13px] px-2.5 rounded-[8px]" style={{ height: 30, minWidth: 78,
        background: weight != null ? 'var(--d-accent-weak)' : 'var(--d-panel-3)',
        color: weight != null ? 'var(--d-accent)' : 'var(--d-text-3)' }}>
      {weight != null ? weight : 'add'}<span className="text-[10px] opacity-70 ml-0.5">kg</span>
    </button>
  )
}

export default function FitnessPage() {
  const [{ goals }] = useHomeGoals()
  const nativeApp = isNativeApp()
  const os = useOs()
  const { logs: foodLogs } = useFood()
  const [sessions, setSessions] = usePersistentState('afd-sessions', [], Array.isArray)
  const [exerciseProgress, setExerciseProgress] = useWorkoutProgress()
  const [swaps] = useWorkoutSwaps()
  const [inbody] = useInbodyReadings()
  const [metric, setMetric] = useState('weight')

  const today = dateKey(useClock())
  const todaySession = sessions.find(s => s.date === today)
  const { program, legacyProgram, exerciseCatalog, weights, setWeights, programId, activeProgramId, setActiveProgramId } =
    useWorkoutPrograms(todaySession ? sessionProgramId(todaySession) : undefined)
  const suggested = daylineWorkout({ date: today, programId, program, legacyProgram, sessions, session: todaySession, progress: exerciseProgress, swaps })?.day
    ?? nextProgramWorkoutIdx(program, sessions, programId)
  const [selectedWorkout, setSelectedWorkout] = useState(null)
  const day = todaySession ? Math.max(0, Math.min(program.length - 1, sessionIdx(todaySession, program))) : selectedWorkout?.date === today && selectedWorkout.programId === programId ? selectedWorkout.index : suggested
  const done = !!todaySession
  const { exercises, swapExercise } = useWorkoutExercises({
    date: today, programId, day, program, legacyProgram, session: todaySession, setSessions,
  })
  const progressKey = workoutProgressKey(today, program[day].name)
  const completedExercises = checkedExercises(exerciseProgress, progressKey)
  const nextExercise = exercises.find(exercise => !completedExercises.includes(exercise.name))
  const toggleExercise = name => setExerciseProgress(previous => {
    const checked = checkedExercises(previous, progressKey)
    return { ...previous, [progressKey]: checked.includes(name) ? checked.filter(item => item !== name) : [...checked, name] }
  })
  const effWeight = name => workingWeight({ session: todaySession, weights, sessions, name, date: today, legacyProgram })

  const setWeight = (name, val) => {
    setWeights(prev => withWeight(prev, name, val))
    if (todaySession) setSessions(prev => prev.map(s => {
      if (s.date !== today) return s
      const w = { ...(s.weights || {}) }; if (val == null) delete w[name]; else w[name] = val
      return { ...s, weights: w }
    }))
  }

  const toggleDone = () => {
    if (done) { setSessions(prev => prev.filter(s => s.date !== today)); return }
    const snap = workoutSnapshot(exercises, effWeight)
    setSessions(prev => [...prev, { date: today, programId, idx: day, name: program[day].name, ...snap }])
    os?.announce(`SESSION LOGGED · ${program[day].name}`, 'var(--acc-fit)')
  }

  const weekCount = weeklyTrainingGoal(sessions, goals.weeklyWorkouts, new Date(`${today}T12:00:00`)).current

  const readings = useMemo(() => [...inbody].sort((a, b) => (a.date < b.date ? -1 : 1)), [inbody])
  const latest = readings[readings.length - 1] || { weight: 0, smm: 0, fatMass: 0, fatPct: 0 }
  const prev = readings[readings.length - 2]
  const selMetric = METRICS.find(m => m.key === metric)
  const chartData = readings.filter(r => r[metric] != null).map(r => ({ date: r.date, value: r[metric] }))
  const bodyGoal = bodyFatGoal(inbody, goals.fatPct, new Date(`${today}T12:00:00`))
  const toGoal = bodyGoal.remaining == null ? '\u2014' : bodyGoal.remaining.toFixed(1)

  const history = useMemo(
    () => [...sessions].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12),
    [sessions],
  )
  const fmtDay = d => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

  // Compact WHOOP energy snapshot
  const [cycles, setCycles] = useState(null)
  useEffect(() => {
    let alive = true
    const load = async () => { const c = await fetchWhoopCycles(); if (alive) setCycles(c) }
    void load()
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load() }, WHOOP_POLL_MS)
    return () => { alive = false; clearInterval(id) }
  }, [])

  const energy = useMemo(() => {
    if (!cycles?.connected || !cycles.cycles?.length) return null
    const burn = {}; cycles.cycles.forEach(c => { if (!c.partial) burn[c.date] = c.kcal })
    const days = []
    for (let i = 1; i <= 7; i++) { const d = new Date(`${today}T12:00:00`); d.setDate(d.getDate() - i); const k = dateKey(d); if (burn[k] != null) days.push({ k, burned: burn[k], eaten: (foodLogs[k] || []).reduce((a, e) => a + e.kcal, 0) }) }
    if (!days.length) return null
    const maintenance = Math.round(days.reduce((a, d) => a + d.burned, 0) / days.length)
    const logged = days.filter(d => d.eaten > 0)
    const avgIntake = logged.length ? Math.round(logged.reduce((a, d) => a + d.eaten, 0) / logged.length) : 0
    const avgDeficit = logged.length ? Math.round(logged.reduce((a, d) => a + (d.burned - d.eaten), 0) / logged.length) : 0
    const predictedKg = (avgDeficit * 7) / 7700
    return { maintenance, avgIntake, predictedKg, loggedDays: logged.length }
  }, [cycles, foodLogs, today])

  return (
    <div className="d-enter space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-4 items-start">
        {/* Workout console */}
        <Card className="d-workout-console" aria-label="Workout">
          <WorkoutFocus key={progressKey} name={todaySession?.name ?? program[day].name} date={today} exercises={exercises}
            completed={completedExercises} logged={done} sessions={sessions} onComplete={toggleExercise} onLog={toggleDone} />
          <WorkoutGymSelector desktop value={activeProgramId} onChange={setActiveProgramId}
            loggedProgramId={todaySession ? sessionProgramId(todaySession) : undefined} />
          <WorkoutProgramGuide programId={programId} day={{ ...program[day], exercises }} desktop />
          {!done && <Segmented className="mb-3" value={day} onChange={index => setSelectedWorkout({ date: today, programId, index })}
            options={program.map((d, i) => ({ value: i, label: d.name.split(' & ')[0] }))} />}
          <table className="d-table">
            <thead><tr><th style={{ width: 34 }}>#</th><th>Exercise</th><th>Sets</th><th style={{ textAlign: 'right' }}>Weight</th></tr></thead>
            <tbody>
              {exercises.map((e, i) => (
                <tr key={`${today}:${programId}:${day}:${e.name}`} data-next={!done && nextExercise === e || undefined}>
                  <td><button type="button" className="d-exercise-toggle d-num" aria-pressed={completedExercises.includes(e.name)}
                    aria-label={`${completedExercises.includes(e.name) ? 'Mark incomplete' : 'Mark complete'}: ${e.name}`} onClick={() => toggleExercise(e.name)}>
                    {completedExercises.includes(e.name) ? <Check size={15} aria-hidden="true" /> : i + 1}
                  </button></td>
                  <td className="d-t1 font-medium"><WorkoutExerciseName exercise={e} sessions={sessions} date={today}
                    catalog={exerciseCatalog.filter(item => !exercises.some((other, index) => index !== i && exerciseId(other.name) === exerciseId(item.name)))}
                    onSwap={name => swapExercise(i, name)} desktop /></td>
                  <td className="d-num">{e.sets}{e.perLeg ? ' /leg' : ''}
                    {e.rest != null && <span className="block text-[10px] d-t3">{e.rest}s rest</span>}
                  </td>
                  <td style={{ textAlign: 'right' }}><WeightCell weight={effWeight(e.name)} onCommit={v => setWeight(e.name, v)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button className="mt-3" variant={done ? 'outline' : 'primary'} onClick={toggleDone}>{done ? 'Undo workout' : 'Finish workout'}</Button>
        </Card>

        {/* Right rail — small cards stacked to match the console height */}
        <div className="space-y-4">
          <Card eyebrow="This week" title="Training load">
            <div className="flex items-center justify-between">
              <Stat label="Sessions" value={`${weekCount}/${goals.weeklyWorkouts}`} />
              <Ring pct={weekCount / goals.weeklyWorkouts} size={64} stroke={7}>
                <span className="text-[14px] font-semibold d-num d-t1">{weekCount}</span>
              </Ring>
            </div>
          </Card>

          <Card eyebrow="Recent" title="Workout history">
            {history.length === 0 ? (
              <p className="text-[13px] d-t3">No sessions logged yet — finish a workout to start the streak.</p>
            ) : (
              <div className="space-y-1 max-h-[300px] d-scroll -mr-1 pr-1">
                {history.map(s => {
                  const lifts = Object.keys(s.weights || {}).length
                  return (
                    <div key={s.date} className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-[10px]" style={{ background: 'var(--d-panel-3)' }}>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium d-t1 truncate">{s.name}</div>
                        <div className="text-[11px] d-t3 d-num">{fmtDay(s.date)}</div>
                      </div>
                      <Badge tone={lifts ? 'accent' : 'neutral'}>{lifts} {lifts === 1 ? 'lift' : 'lifts'}</Badge>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Body composition — full width so the chart can breathe */}
      <Card eyebrow="InBody" title="Body composition"
        actions={
          <Segmented value={metric} onChange={setMetric}
            options={METRICS.map(m => ({ value: m.key, label: m.label }))} />
        }>
        <div className="flex items-center gap-5 mb-4">
          <Ring pct={bodyGoal.progress ?? 0} size={88} stroke={8}>
            <div>
              <span className="text-[22px] font-semibold d-t1 d-num leading-none">{bodyGoal.current ?? '\u2014'}<span className="text-[12px] d-t3">%</span></span>
              <div className="text-[10px] d-t3 mt-0.5">body fat</div>
            </div>
          </Ring>
          <div className="flex items-center gap-2.5 flex-wrap">
            <Badge tone="accent">{toGoal} pts to goal {goals.fatPct}%</Badge>
            <span className="text-[12px] d-t2 d-num">{latest.weight}kg · {latest.smm}kg muscle</span>
            {prev && <span className="text-[11px] d-t3 d-num">{(latest.weight - prev.weight >= 0 ? '+' : '')}{(latest.weight - prev.weight).toFixed(1)}kg since last</span>}
          </div>
        </div>
        <LineChart data={chartData} unit={selMetric.unit} height={240} />
      </Card>

      {/* Energy */}
      <Card eyebrow="WHOOP · 7 days" title="Energy balance">
        {!energy ? (
          <div className="flex items-center justify-between gap-4">
            <p className="text-[13px] d-t3">{nativeApp ? 'WHOOP data and logged food days build the energy model.' : 'Connect WHOOP and log food days to build the energy model.'}</p>
            {!nativeApp && <Button size="sm" variant="primary" onClick={connectWhoop}>Connect WHOOP</Button>}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-4">
            <div><div className="d-eyebrow">Maintenance</div><NumberFlow value={energy.maintenance} className="d-h2 d-t1 block mt-1" /><div className="text-[11px] d-t3 mt-0.5">avg burn</div></div>
            <div><div className="d-eyebrow">Avg intake</div><NumberFlow value={energy.avgIntake} className="d-h2 d-t1 block mt-1" /><div className="text-[11px] d-t3 mt-0.5">{energy.loggedDays} food days</div></div>
            <div><div className="d-eyebrow">Weekly fat</div><div className={`d-h2 d-num mt-1 ${energy.predictedKg >= 0 ? 'd-up' : 'd-down'}`}>{energy.predictedKg >= 0 ? '−' : '+'}{Math.abs(energy.predictedKg).toFixed(2)}</div><div className="text-[11px] d-t3 mt-0.5">kg projected</div></div>
            <div><div className="d-eyebrow">To goal</div><div className="d-h2 d-t1 d-num mt-1">{toGoal}%</div><div className="text-[11px] d-t3 mt-0.5">body fat</div></div>
          </div>
        )}
      </Card>
    </div>
  )
}
