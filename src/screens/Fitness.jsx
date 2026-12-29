import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Activity, Check, ChevronDown, Clock, Dumbbell, HeartPulse, MapPin, Plus, Scale as ScaleIcon, ShieldCheck } from 'lucide-react'
import { motionEnabled } from '../mobile/motion'
import { useCurrentDaySelection, usePersistentState, useSaveStatus } from '../hooks'
import { useOs } from '../os'
import { useHomeGoals } from '../useHomeGoals'
import { useInbodyReadings } from '../useInbodyReadings'
import WorkoutCalendar from '../WorkoutCalendar.jsx'
import Block from '../WorkoutBlock'
import { movement } from '../hypertrophy'
import { useWorkoutPrograms } from '../useWorkoutPrograms'
import { useWorkoutSwaps } from '../useWorkoutExercises'
import { useFood } from '../store'
import { nextProgramWorkoutIdx, WORKOUT_GYMS } from '../workoutPrograms'
import { actualId, gymLabel as gymName, withSubstitution, canConfirmMachine } from '../workoutRotation'
import WorkoutGymSelector from '../WorkoutGymSelector'
import { allowedExercise, confirmedSets, createDraft, defaultConvention, forMove, formatClock, matchingHistory, previousSetLabel, prescription, selectExercise, sessionSnapshot, validDraft } from '../workoutSession'
import { weeklyTrainingGoal } from '../homeInsights'
import { WeighIn } from '../mobile/Widgets'
import { fetchWhoopCalories, WHOOP_POLL_MS } from '../whoop'
import { WhoopEnergyPanel } from '../whoopInsights'
import WorkoutLive from '../WorkoutLive'
import WorkoutReview, { SessionList } from '../WorkoutReview'
import { InbodyEditor, ScaleCount, WorkoutBody } from '../WorkoutBody'
import { MovementSettings, StationForm } from '../WorkoutPlan'
import { Line, Popup } from '../WorkoutKit'

const tabs = ['workout','progress','program']
const validPreferences = value => value && typeof value === 'object' && !Array.isArray(value)
const validLive = value => value == null || validDraft(value)
const empty = []
const modalNames = {
  missed:'Log past workout', removeMissed:'Undo workout log?',
  gym:'Workout gym', constraints:'Movement settings', edit:'Edit template', add:'Add exercise',
  inbody:'Add InBody scan', whoop:'WHOOP', plan:'Session plan', undo:'Undo workout?',
}

function WhoopDetail() {
  const { totals } = useFood()
  const [whoop, setWhoop] = useState(null)
  useEffect(() => {
    let current = true
    const load = async () => {
      if (document.hidden) return
      const result = await fetchWhoopCalories().catch(() => ({ connected:false, error:true }))
      if (current) setWhoop(result)
    }
    void load()
    const ticker = setInterval(load, WHOOP_POLL_MS)
    document.addEventListener('visibilitychange',load)
    return () => { current = false; clearInterval(ticker); document.removeEventListener('visibilitychange',load) }
  }, [])
  return <WhoopEnergyPanel whoop={whoop} eaten={totals.kcal} protein={totals.protein}/>
}

function useRestReminder(draft, save, announce) {
  const deadline = draft?.restUntil
  useEffect(() => {
    if (!deadline) return
    let timer
    const check = () => {
      clearTimeout(timer)
      if (document.hidden) return
      const remaining = deadline - Date.now()
      if (remaining > 0) {
        timer = setTimeout(check, remaining)
        return
      }
      let claimed = false
      const saved = save(current => {
        if (current?.restUntil !== deadline) return current
        claimed = true
        return { ...current, restUntil:null }
      })
      if (claimed && saved) announce('Rest complete', 'var(--acc-fit)')
    }
    timer = setTimeout(check, Math.max(0,deadline-Date.now()))
    document.addEventListener('visibilitychange',check)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange',check) }
  }, [deadline, save, announce])
}

export default function Fitness({ active = true, onNavigate }) {
  const { announce } = useOs()
  const [{ goals }] = useHomeGoals()
  const [all, saveSessions] = usePersistentState('afd-sessions', empty, Array.isArray)
  const [pending, saveDraft] = usePersistentState('afd-live-workout', null, validLive)
  const [settings, setSettings] = usePersistentState('afd-training-preferences', {}, validPreferences)
  const { failed, retry, conflicts } = useSaveStatus()
  const [inbody] = useInbodyReadings()
  const [swaps, saveSwaps] = useWorkoutSwaps()
  const [date,setDate,today] = useCurrentDaySelection()
  const [selection, select] = useState(null)
  const [monthly, setMonthly] = useState(false)
  const [stack, setStack] = useState([{page:'workout'}])
  const [sheet, open] = useState(null)
  const [edit, setEdit] = useState(null)
  const [focused, focus] = useState(false)
  const [expandedSession, setExpandedSession] = useState(null)
  const [lastFinish, setLastFinish] = useState(null)
  const [missed, setMissed] = useState(null)
  const root = useRef(null)
  const workoutTitle = useRef(null)
  const current = stack.at(-1)
  const { page } = current
  const body = ['progress','scans','month','volume','history'].includes(page)
  const sessions = all.filter(s => s.date <= today).sort((a,b) => b.date.localeCompare(a.date))
  const failedLog = failed.includes('afd-sessions')
  const saved = pending && !failedLog && sessions.find(s => s.id === pending.id)
  const draft = saved ? null : pending
  const live = !!(active && focused && draft)
  const { program, programId, activeProgramId, setActiveProgramId, setProgram } = useWorkoutPrograms(draft?.programId)
  const preferences = settings[programId] ?? {}
  const patch = values => setSettings(old => ({ ...old, [programId]: { ...old[programId], ...values } }))
  const gym = gymName(programId)
  const training = weeklyTrainingGoal(sessions, goals.weeklyWorkouts, new Date(today+'T12:00:00'))
  const suggested = forDate => nextProgramWorkoutIdx(program, sessions.filter(s => s.date <= forDate), programId)
  const idx = selection?.date === date && selection.idx != null ? selection.idx : suggested(date)
  const plan = program[idx] ?? program[0]
  const selected = (selection?.sessionId && sessions.find(s => s.date === date && s.id === selection.sessionId))
    || sessions.find(s => s.date === date)
  const moves = [...new Map(program.flatMap(p => p.exercises).map(e => [actualId(e), e])).values()]
  const rotationKey = (forDate, day) => [forDate, programId, day, 'v5'].join(':')
  const prepare = (exercise, i, forDate, day) => {
    const replacement = swaps[rotationKey(forDate, day)]?.[i]
    const e = replacement && replacement !== exercise.name ? withSubstitution(exercise, replacement) : exercise
    const setup = preferences.stations?.[e.name]
    const configured = { ...e, ...(replacement && replacement !== exercise.name ? movement(replacement) : null), slotId:exercise.slotId, exerciseId:actualId(e), convention:e.convention ?? defaultConvention(e.name) }
    if (setup && !Object.hasOwn(e,'station')) return { ...configured, ...setup, plannedKg:null }
    return configured
  }
  const substitute = name => {
    const key = rotationKey(date, idx)
    saveSwaps(prev => ({ ...prev, [key]:{ ...prev[key], [edit]:name } }))
    close()
  }
  const displayed = draft ?? selected ?? plan
  const ordered = draft?.exercises ?? (selected ? selected.exercises ?? Object.keys(selected.weights ?? {}).map(name => ({name})) : plan.exercises.map((e,i) => prepare(e,i,date,idx)))
  const navigate = (key, props = {}) => {
    open(null)
    setStack(old => tabs.includes(key) ? [{page:key}] : [...old,{page:key,...props}])
  }
  const back = () => setStack(s => s.length > 1 ? s.slice(0,-1) : [{page:'workout'}])
  const close = () => open(null)
  const blocked = conflicts.some(c => ['afd-sessions','afd-live-workout'].includes(c.key))
  const choose = day => { select({ idx:day, date, gym:programId }); navigate('workout') }
  const start = (forDate = date, day = idx) => {
    close()
    if (draft) { focus(true); return }
    const logged = sessions.find(s => s.date === forDate)
    if (logged) return navigate('recap',{session:logged})
    const base = program[day]
    if (!base || blocked) return announce('Review save conflicts before starting.', 'var(--down)')
    const exercises = base.exercises.map((e,i) => prepare(e,i,forDate,day))
    const next = createDraft({ date:forDate, today, plan:{ ...base, week:Math.min(8,1+Math.floor(sessions.filter(s=>s.templateVersion===5 && s.date<forDate).length/4)), exercises }, idx:day, programId, preferences })
    if (!next) {
      select({date:forDate, idx:day, gym:programId})
      navigate('program')
      announce('Review unsupported set targets before starting.', 'var(--down)')
      return
    }
    saveDraft(next)
    focus(true)
    setLastFinish(null)
  }
  const fromOutside = useEffectEvent(event => {
    const { section, workout } = event.detail ?? {}
    const target = event.detail?.date ?? today
    focus(false)
    close()
    setDate(target)
    const day = workout?.programId === programId ? workout.day : suggested(target)
    select({ idx:day, date:target, gym:programId })
    if (section === 'live') return start(target,day)
    if (section === 'inbody') { navigate('progress'); open('inbody'); return }
    if (section === 'constraints') { navigate('program'); open('constraints'); return }
    if (section === 'recap') {
      const logged = sessions.find(s => s.date === target && (event.detail.sessionId == null || s.id === event.detail.sessionId))
      return logged ? navigate('recap',{session:logged}) : navigate('history')
    }
    const next = ['progress','history','scans','volume','month','program'].includes(section) ? section : 'workout'
    setStack(next === 'workout' ? [{page:next}] : [{page:'workout'}, {page:next}])
  })
  useEffect(() => {
    const onOpen = event => fromOutside(event)
    window.addEventListener('afd-open-fitness',onOpen)
    return () => window.removeEventListener('afd-open-fitness',onOpen)
  }, [])
  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent('afd-live-mode',{ detail:live }))
    return () => { if (live) window.dispatchEvent(new CustomEvent('afd-live-mode',{detail:false})) }
  }, [live])
  useLayoutEffect(() => {
    root.current?.closest('.screen-scroll')?.scrollTo({ top:0 })
  }, [page, live])
  useRestReminder(draft,saveDraft,announce)
  const finish = () => {
    if (failedLog || blocked) return
    const day = program.findIndex(day => day.name === draft.name)
    const rotationDay = draft.rotationDay ?? (day >= 0 ? day : suggested(draft.date))
    const session = sessionSnapshot({ ...draft, rotationDay })
    if (!session) return
    if (!saveSessions(prev => prev.some(s => s.id === session.id) ? prev : [...prev,session])) return
    select(null)
    setLastFinish({draft,session})
    const cleared = saveDraft(null)
    focus(false)
    setDate(draft.date)
    navigate('recap',{session})
    if (!cleared) return announce('Session saved. Retry clearing the draft in Settings.', 'var(--down)')
    announce('Session saved · '+session.sets.length+(session.sets.length===1?' set':' sets'),'var(--acc-fit)')
  }
  const undo = () => {
    if (!lastFinish || draft || blocked) return
    const { draft:resume, session } = lastFinish
    const stored = sessions.find(s => s.id === session.id)
    if (JSON.stringify(stored) !== JSON.stringify(session)) return announce('This session has changed. Review history.', 'var(--down)')
    if (!saveDraft({ ...resume, restUntil:null })) return
    if (!saveSessions(prev => prev.filter(s => s.id !== session.id))) return
    setLastFinish(null)
    navigate('workout')
    focus(true)
  }
  const persistLive = update => {
    if (blocked) return false
    const liveMove = update.exercises[draft.cursor]
    const saved = saveDraft(update)
    if (saved && liveMove !== draft.exercises[draft.cursor] && liveMove?.convention) {
      const { station,convention,increment } = liveMove
      patch({stations:{ ...preferences.stations, [liveMove.name]:{ station,convention,increment } }})
    }
    return saved
  }
  if (live) {
    const currentMove = draft.exercises[draft.cursor]
    const choices = [...(currentMove.alternatives ?? []), ...moves.map(e => e.name)]
    const candidates = [...new Set(choices)]
      .filter(name => name !== 'Machine Hip Thrust' && !draft.exercises.some(e => e.name === name))
      .map(name => ({ ...withSubstitution(currentMove, name), ...movement(name), ...moves.find(e=>e.name===name), slotId:currentMove.slotId, sets:currentMove.sets, ...preferences.stations?.[name] }))
    if (preferences.machines) candidates.sort((a,b) => Number(/machine/i.test(b.name)) - Number(/machine/i.test(a.name)))
    return <div ref={root} className="ft-live-root">
      <WorkoutLive draft={draft} save={persistLive} sessions={sessions} gym={gym} preferences={preferences} candidates={candidates}
        minimize={() => { focus(false); navigate('workout'); onNavigate?.('today') }}
        failed={failedLog || failed.includes('afd-live-workout') || blocked} retry={retry}
        finish={finish} discard={() => { if (!blocked && saveDraft(null)) { focus(false);navigate('workout') } }}/>
    </div>
  }
  const editMove = i => { setEdit(i); open(i === -1 ? 'add' : 'edit') }
  const saveTemplate = exercise => {
    const updated = edit === -1 ? [...plan.exercises,exercise] : plan.exercises.map((e,i) => i === edit ? exercise : e)
    const ok = setProgram(prev => prev.map((day,i) => i === idx ? { ...day, exercises:updated } : day))
    close()
    if (ok && edit >= 0 && swaps[rotationKey(date, idx)]?.[edit]) substitute(exercise.name)
    if (ok) announce('Template saved · Future sessions only')
  }
  const selectDate = (next, sessionId) => {
    setDate(next)
    select(sessionId ? {date:next,sessionId} : null)
  }
  const pickDay = day => {
    selectDate(day)
    // After scrolling through a long month the selected workout can be above the viewport.
    workoutTitle.current?.scrollIntoView({block:'nearest',inline:'nearest',behavior:motionEnabled()?'smooth':'instant'})
  }
  const logMissed = () => {
    if (blocked || failedLog || selected || draft?.date === date || date >= today ||
      missed?.date !== date || missed.programId !== programId || !program[missed.idx]) return
    const session = {
      id:crypto.randomUUID(), date, programId, rotationDay:missed.idx, idx:missed.idx, name:program[missed.idx].name,
      templateVersion:5, templateId:program[missed.idx].templateId, completionOnly:true, sets:[], exercises:[], weights:{},
    }
    let added = false
    const ok = saveSessions(prev => {
      if (prev.some(s => s.date === date)) return prev
      added = true
      return [...prev,session]
    })
    close()
    if (ok && added) {
      select(null)
      navigate('recap',{session})
      announce(session.name + ' logged · ' + date,'var(--acc-fit)')
    }
  }
  const prior = sessions.find(s => s.programId === programId && s.date < date)
  const asideSession = selected ?? (date === today ? prior : null)
  const asideSessionKey = asideSession?.id ?? asideSession?.date
  const asideSessionExpanded = asideSessionKey != null && expandedSession === asideSessionKey
  const asideMoves = asideSession?.exercises ?? Object.keys(asideSession?.weights ?? {}).map(name => ({name}))
  const activeWorkout = page === 'workout'
  const dayLabel = date === today ? 'Today' : new Date(date+'T12:00:00').toLocaleDateString('en-US',{
    weekday:'short',month:'short',day:'numeric',year:date.slice(0,4) !== today.slice(0,4) ? 'numeric' : undefined,
  })
  const returnToday = date !== today && <button className="ft-today" onClick={() => selectDate(today)}>Today</button>
  const sectionTitle = <div className="m-title">
    <div><h1>Fitness</h1>{!activeWorkout && date !== today && <div>{dayLabel} · {returnToday}</div>}</div>
    <button className="ft-gym" aria-label="Workout gym" onClick={() => open('gym')}>{gym}<ChevronDown size={14}/></button>
  </div>
  const recap = current.session && sessions.find(s => current.session.id ? current.session.id === s.id : current.session.date === s.date)
  const reviewing = selected && draft?.date !== date
  const missedDay = date < today && !selected && draft?.date !== date
  const browsingDraft = draft && (reviewing || missedDay)
  const exerciseCount = asideMoves.length
  const earlier = sessions.filter(s => s.date < (draft?.date ?? date))
  const lastFor = move => matchingHistory(earlier,programId,move)[0]
  const planHistory = sheet === 'plan' && ordered[edit] && lastFor(ordered[edit])
  const preview = page === 'program' ? program[idx].exercises : ordered
  const primary = <>
    {tabs.includes(page) && <>
      {sectionTitle}
      <div className="m-ranges m-tabs" role="group" aria-label="Fitness view">
        {tabs.map(tab => {
          const logged = tab === 'workout' && reviewing
          return <button key={tab} onClick={() => navigate(tab)} aria-pressed={page === tab}
            className={logged ? 'ft-logged' : undefined} aria-description={logged ? 'Workout logged' : undefined}>
            {logged && <Check size={16} strokeWidth={3}/>}{tab[0].toUpperCase()+tab.slice(1)}
          </button>
        })}
      </div>
    </>}
    {activeWorkout && <>
      <section className="ft-hero" aria-label="Workout">
        <div className="ft-session-title" ref={workoutTitle} aria-live="polite">
          <h2>{reviewing ? selected.name : missedDay ? dayLabel : displayed.name}</h2>
          {returnToday}
        </div>
        {reviewing ? <>
          <p>{dayLabel} · {gymName(selected.programId)} · {selected.completionOnly ? 'Completion only' :
            exerciseCount ? exerciseCount+(exerciseCount===1?' exercise':' exercises') : 'Workout logged'}</p>
          <button onClick={() => navigate('recap',{session:selected})}>Review session</button>
        </> : missedDay ? <>
          <p>No workout logged</p>
          <button onClick={() => { setMissed(null); open('missed') }}>Log past workout</button>
        </> : <>
          <p>{programId === 'beirut' ? 'Heartcore Beirut' : 'Doha · Home Gym'} · {ordered.length} exercises{draft && ' · '+draft.sets.length+(draft.sets.length===1?' set logged':' sets logged')}</p>
          {!draft && <p>Day {idx + 1} of 4 · Leave {sessions.filter(s=>s.templateVersion===5).length<4?'2–3':'1–2'} reps in reserve</p>}
          {draft && draft.date !== today && <p>Started {draft.date}</p>}
          <button onClick={() => start()}>{draft ? 'Resume workout' : 'Start workout'}</button>
        </>}
      </section>
      {browsingDraft && <button className="ft-resume" onClick={() => focus(true)}>Resume workout · {draft.name}</button>}
      <WorkoutCalendar {...{sessions,today,navigate,training,selectDate,pickDay,monthly,setMonthly}} selectedDate={date}/>
    </>}
    {['workout','program'].includes(page) && <Block {...{sessions,today,plan}}/>}
    {page === 'program' && <>
      <h2>Four-day rotation</h2>
      <div className="ft-card">
        {program.map((day,i) => <Line key={day.name} icon={Dumbbell} title={day.name} sub={'Day '+(i+1)+' · '+day.exercises.length+' exercises'}
          value={i === idx ? 'Selected' : i === suggested(date) ? 'Up next' : ''} onClick={() => select({date,idx:i,gym:programId})}/>)}
        <button className="ft-soft" onClick={() => choose(idx)}>{draft ? 'View active workout' : 'Open workout'}</button>
      </div>
      <p className="ft-note">Plan edits apply to future sessions. Existing sets and active workouts keep their original targets.</p>
    </>}
    {((activeWorkout && !browsingDraft && !missedDay) || page === 'program') && <div className="ft-card">
      <div className="ft-between">
        <h2>{activeWorkout ? 'Session' : plan.name}</h2>
        {activeWorkout && <button onClick={() => navigate('program')}>Edit plan</button>}
      </div>
      {preview.map((move,i) => {
        const target = prescription(move)
        const unavailable = !allowedExercise(move,preferences)
        const count = target?.count
        const confirmed = draft ?? selected
        const past = activeWorkout && (!selected || draft) && lastFor(move)
        const kg = move.plannedKg
        const logged = activeWorkout && confirmed && forMove(confirmed,move)
        const sub = !activeWorkout ? (target ? target.rest+'s rest' : 'Review target') :
          logged ? (logged.length ? logged.length+(logged.length===1?' set logged':' sets logged') : selected && !draft ? 'View saved session' : 'Queued') :
          unavailable ? 'Excluded · swap in session' : kg != null ? kg+' kg planned' : move.convention === 'Bodyweight' ? 'Bodyweight' : 'Set load in workout'
        return <Line key={i} title={(i+1)+'. '+move.name} sub={<>{[move.primary, sub, move.reference].filter(Boolean).join(' · ')}
            {past && <span className="ft-previous">Last time · {previousSetLabel(past.sets)}</span>}</>} value={count ? move.sets+(move.perLeg ? ' /side' : '') : null}
          onClick={() => {
            if (!activeWorkout) editMove(i)
            else if (draft) { saveDraft(selectExercise(draft,i));focus(true) }
            else if (selected) navigate('recap',{session:selected})
            else {setEdit(i);open('plan')}
          }}/>
      })}
      {page === 'program' && <button className="ft-text" onClick={() => editMove(-1)}><Plus size={17}/>Add exercise</button>}
    </div>}
    {(activeWorkout || page==='program') && <div className="ft-card ft-folded-settings">
      <Line icon={ShieldCheck} title="Movement settings" onClick={()=>open('constraints')}/>
      <Line icon={HeartPulse} title="WHOOP" onClick={()=>open('whoop')}/>
    </div>}
    {['progress','scans'].includes(page) && <WorkoutBody {...{page, navigate,open,today,goals,training,back}}/>}
    {!tabs.includes(page) && page !== 'scans' && (page !== 'recap' || recap ?
      <WorkoutReview {...current} session={recap} {...{today,sessions,navigate,back,training,goals,inbody}}
        removeMissed={() => open('removeMissed')}
        undo={recap?.id && recap.id === lastFinish?.session.id ? () => open('undo') : null}
        returnToWorkout={() => { selectDate(recap.date,recap.id); navigate('workout') }}/>
      : <button className="ft-soft" onClick={back}>Session unavailable · Back</button>)}
  </>
  return <div ref={root} className={'ft-shell ft-'+page} style={{'--acc':'var(--acc-fit)'}}>
    <div className="ft-main">{primary}</div>
    {body ? <aside>
      {page !== 'history' && <>
        <h2>Training history</h2>
        <div className="ft-card"><SessionList sessions={sessions.slice(0,3)} navigate={navigate}/></div>
      </>}
      <h2>This month</h2>
      <div className="ft-card">
        <ScaleCount today={today} onClick={() => navigate('progress')}/>
        <Line icon={Activity} title="Working sets" value="View" onClick={() => navigate('volume')}/>
        <Line icon={ScaleIcon} title="Compare scans" onClick={() => navigate('scans')}/>
      </div>
    </aside> : <aside>
      <h2>{asideSession ? selected ? 'Selected workout' : 'Previous session' : 'No workout logged'}</h2>
      {asideSession && <p>{gymName(asideSession.programId)} · {asideSession.date}</p>}
      <div className="ft-card">
        {asideSession ? <>
          <button className="ft-line ft-session-toggle" aria-expanded={asideSessionExpanded}
            aria-controls="ft-session-details"
            onClick={() => setExpandedSession(asideSessionExpanded ? null : asideSessionKey)}>
            <Dumbbell size={19} aria-hidden="true"/>
            <span><b>{asideSession.name}</b><small>{gymName(asideSession.programId)} · {asideSession.completionOnly ? 'Completed' : Array.isArray(asideSession.sets) ? confirmedSets(asideSession).length+' sets' : 'Legacy log'}</small></span>
            <strong>{new Date(asideSession.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</strong>
            <ChevronDown size={16} aria-hidden="true"/>
          </button>
          {asideSessionExpanded && <div className="ft-session-details" id="ft-session-details">
            {asideSession.completionOnly ? <p className="ft-note">Completed · No sets recorded</p> :
              asideMoves.length ? asideMoves.map((move,i) => {
                const sets = forMove(asideSession,move)
                return <div className="ft-session-detail-row" key={move.slotId ?? move.name ?? i}>
                  <span><b>{move.name}</b><small>{sets.length
                    ? sets.map(set => set.kg+' × '+set.reps).join(' · ')+' · '+(move.station || 'No station')+' · '+move.convention
                    : asideSession.weights?.[move.name] == null ? 'No recorded load' : asideSession.weights[move.name]+' kg · Saved load'}</small></span>
                  {sets.length > 0 && <strong>{sets.length} {sets.length === 1 ? 'set' : 'sets'}</strong>}
                </div>
              }) : <p className="ft-note">No exercise details recorded.</p>}
          </div>}
          <Line icon={Activity} title="Working sets" value={asideSession.sets ? confirmedSets(asideSession).length : 'Unknown'} onClick={() => navigate('volume',{date:asideSession.date})}/>
          <Line icon={Clock} title="Duration" value={asideSession.duration == null ? '—' : formatClock(asideSession.duration)} onClick={() => navigate('history')}/>
        </> : date !== today ? <p className="ft-note">There was no workout recorded on {date}.</p> :
          <p className="ft-note">No earlier session at this gym.</p>}
      </div>
    </aside>}
    <WeighIn onClose={sheet === 'weigh' && active ? close : null}/>
    {sheet && active && sheet !== 'weigh' && <Popup key={sheet} title={modalNames[sheet]} close={close}>
      {sheet === 'whoop' && <WhoopDetail/>}
      {sheet === 'missed' && <>
        <h2>{gym} · {date}</h2>
        {!draft && <WorkoutGymSelector value={programId} onChange={id => { setActiveProgramId(id); setMissed(null) }}/> }
        {program.map((day,i) => <Line key={i} title={day.name} icon={Dumbbell}
          value={missed?.idx === i ? 'Selected' : ''}
          onClick={() => setMissed({date,programId,idx:i})}/>)}
        <p className="ft-note">Counts toward your weekly goal. Sets, weights and duration stay blank.</p>
        {blocked || failedLog ? <p role="alert">Resolve the save issue in Settings first.</p> :
          selected || draft?.date === date ? <p>This date already has a workout.</p> :
          <>
            <button className="ft-primary" disabled={!missed || missed.date !== date || missed.programId !== programId}
              onClick={logMissed}>Mark {program[missed?.idx]?.name ?? 'workout'} complete</button>
            {!draft && <button className="ft-soft" disabled={!missed || missed.date !== date || missed.programId !== programId}
              onClick={() => start(date,missed.idx)}>Enter sets instead</button>}
          </>}
      </>}
      {sheet === 'removeMissed' && recap?.completionOnly && <>
        <p>Remove {recap.name} from {recap.date}?</p>
        <button className="ft-danger" disabled={blocked || failedLog} onClick={() => {
          if (saveSessions(prev => prev.filter(s => !(s.id === recap.id && s.completionOnly && !s.sets?.length)))) {
            close()
            back()
          }
        }}>Remove workout log</button>
      </>}
      {sheet === 'undo' && <>
        <p>This returns your logged sets to the active workout. Other sessions stay unchanged.</p>
        <button className="ft-primary" onClick={undo}>Resume workout</button>
      </>}
      {sheet === 'inbody' && <InbodyEditor today={today} close={close}/>}
      {sheet === 'constraints' && <MovementSettings {...{gym,preferences,patch,moves}} done={close}/>}
      {sheet === 'gym' && <>
        {WORKOUT_GYMS.map(g => <Line key={g.id} icon={MapPin} title={gymName(g.id)} value={activeProgramId === g.id ? 'Selected' : ''}
          sub={g.id === 'beirut' ? 'Heartcore Beirut' : undefined} disabled={!!draft}
          onClick={() => { setActiveProgramId(g.id);close() }}/>)}
        <p className="ft-note">{draft ? 'Finish your active session before switching gyms.' : 'Both gyms share the same four-day rotation.'}</p>
      </>}
      {sheet === 'plan' && ordered[edit] && <>
        <h2>{ordered[edit].name}</h2><p>{ordered[edit].primary} · {ordered[edit].secondary}</p><p>{ordered[edit].cue} {ordered[edit].notes}</p>
        <Line title="Target" value={ordered[edit].sets+(ordered[edit].perLeg ? ' per side' : '')}/>
        {planHistory && <Line title={'Last time · '+planHistory.date} sub={previousSetLabel(planHistory.sets)+' · '+ordered[edit].convention}/>}
        {ordered[edit].reference && <p>{ordered[edit].reference}</p>}
        {ordered[edit].alternatives?.map(name => <Line key={name} title={'Use '+name} sub="This workout only"
          disabled={ordered.some(item => item.name === name)} onClick={() => substitute(name)}/>)}
        {canConfirmMachine(programId,ordered[edit]) && <Line title="Confirm hip thrust machine is available"
          sub="Use it for this workout" onClick={() => substitute('Machine Hip Thrust')}/>}
        <Line title="Station" value={ordered[edit].station || 'Not set'}/>
        <Line title="Progression" onClick={() => navigate('lift',{move:ordered[edit],programId})}/>
        <Line title="Compare stations" onClick={() => navigate('station',{move:ordered[edit],programId})}/>
        <button className="ft-primary" onClick={() => editMove(edit)}>Edit template</button>
      </>}
      {['edit','add'].includes(sheet) && <StationForm template
        exercise={edit === -1 ? {sets:'3×8–12'} : plan.exercises[edit]}
        others={plan.exercises.filter((_,i) => i !== edit)} save={saveTemplate}/>}
    </Popup>}
  </div>
}
