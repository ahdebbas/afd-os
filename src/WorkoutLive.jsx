import usePhone from './mobile/usePhone'
import WeightHistory from './WeightHistory'
import { tactileTap } from './mobile/motion'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, Clock, History, Link2, List, Lock, LockOpen, MapPin, Minus, Plus, SkipForward, Timer } from 'lucide-react'
import { allowedExercise, decimal, forMove, formatClock, logSet, matchingHistory, prescription, progressEvidence, previewTime, selectExercise, pairExercises, quickExercise, supersetPartner } from './workoutSession'
import BrandMark from './BrandMark'
import { Line, Popup, Switch } from './WorkoutKit'
import { StationForm } from './WorkoutPlan'
import { canConfirmMachine, withSubstitution } from './workoutRotation'
import WorkoutCompanion from './WorkoutCompanion'

function ClockFace({ since, until }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let tick
    const update = () => {
      clearTimeout(tick)
      if (document.hidden) return
      setNow(Date.now())
      tick=setTimeout(update,1000)
    }
    tick=setTimeout(update,1000)
    document.addEventListener('visibilitychange', update)
    return () => { clearTimeout(tick); document.removeEventListener('visibilitychange', update) }
  }, [])
  const clock = formatClock(until ? Math.ceil((until - now) / 1000) : (now - since) / 1000)
  return <time role="timer">{until ? clock.replace(/^0(?=\d:)/, '') : clock}</time>
}

// A decimal separator is narrower than a tabular numeral. Size both inputs
// together so a fractional load stays on the same baseline as the reps.
const digitWidth = value => Math.max(1, String(value).length - (/[.,]/.test(value) ? .5 : 0))

function Stepper({ value, label, step, onChange, min, focus }) {
  const number = decimal(value)
  const adjust = n => onChange(String(Math.max(min, +(n + (number || 0)).toFixed(2))))
  return <div className="ft-step">
    <label>
      <input aria-label={label} value={value} inputMode={label === 'kg' ? 'decimal' : 'numeric'}
        onChange={event => onChange(event.target.value)} onFocus={e => e.target.select()} placeholder="—"
        style={focus ? {width: digitWidth(value)+'ch'} : { width: Math.max(1.15, Math.min(5, String(value).length * .62)) + 'em' }}
        enterKeyHint="done" onKeyDown={e => { if (e.key === 'Enter') e.target.blur() }}/>
      {label}
    </label>
    <div>
      <button disabled={!number || number <= min} aria-label={'Decrease ' + label} onClick={() => adjust(-step)}><Minus size={19}/></button>
      <button aria-label={'Increase ' + label} onClick={() => adjust(step)}><Plus size={19}/></button>
      {!focus && label === 'kg' && step < 10 &&
        <button className="ft-jump" aria-label="Add 10 kg" onClick={() => adjust(10)}>+10</button>}
    </div>
  </div>
}

function FocusSession({ draft, target, index, last, own, show, expand, controls, shortcuts, action, notice, done, kg, reps }) {
  const [quiet, setQuiet] = useState(false)
  const { cursor, exercises, restUntil, editing } = draft
  const move = exercises[cursor]
  const count = Math.min(index + 1, target.count)
  const reference = own ?? last
  const heading = <button className="focus-name" onClick={() => show('Session queue')} aria-haspopup="dialog" aria-live="polite">
    {move.name}<ChevronDown aria-hidden="true"/>
  </button>
  const toggle = <button className="focus-lock" aria-label={quiet ? 'Return to workout' : 'Quiet view'}
    onClick={() => setQuiet(!quiet)}>{quiet ? <LockOpen/> : <Lock/>}</button>
  const extend = restUntil && controls.extend
  const counter = <button className="focus-count" onClick={() => show('Set options')} aria-haspopup="dialog" aria-description="Set options and corrections">
    <span aria-hidden="true">{Array.from({length:target.count},(_,i) =>
      <i key={i} data-state={i<index ? 'done' : i===index ? 'active' : undefined}/>)}</span>
    {done ? 'Complete' : (editing ? 'Edit ' : 'Set ') + count+' of '+target.count}
    {move.perLeg && !done && ' · per side'}
  </button>
  return <div className={'focus-session'+(quiet ? ' is-quiet' : '')} data-rest={!!restUntil || undefined}>
    <div className="focus-header">
      <button className="focus-menu" onClick={() => show('Workout')} aria-haspopup="dialog" aria-label={draft.name+' workout menu'}>{draft.name}<ChevronDown/></button>
      <span>{draft.backdated ? draft.date : <ClockFace since={draft.startedAt}/>}</span>
      {toggle}
    </div>
    {quiet ? <div className="quiet-panel">
      <div className="quiet-row">
        <div className="quiet-lift">{heading}{counter}
          <div className="quiet-value">{restUntil ? <><ClockFace until={restUntil}/>{extend}</> :
            done ? 'Complete' : <>{kg === '' ? '—' : kg}<small>kg</small> <span>×</span> {reps}<small>reps</small></>}</div>
        </div>
        <div className="quiet-ring" style={{'--part':count/target.count}}>{action}</div>
      </div>
      {notice}{controls.edit}{shortcuts}
    </div> : <>
      <div className="focus-body">
        <div className="focus-title">{heading}{counter}</div>
        {restUntil ? <div className="focus-rest">Rest<ClockFace until={restUntil}/>{extend}</div> :
          done ? <CheckCircle2 className="focus-complete"/> : controls.fields}
        <button className="focus-past" aria-label="Weight history" onClick={() => expand(true)}>
          <History aria-hidden="true"/>
          {restUntil && !done ? 'Up next · '+(kg === '' ? '—' : kg)+' kg × '+reps :
            reference ? (own ? 'Last set' : 'Last session')+' · '+reference.kg+' kg × '+reference.reps :
              'Weight history · '+move.sets+(move.perLeg ? ' per side' : '')}
        </button>
      </div>
      {notice}{controls.edit}{shortcuts}{action}
    </>}
  </div>
}

function TimeBudget({ draft }) {
  const [minutes, setMinutes] = useState(25)
  const { seconds, queue } = previewTime(draft, minutes)
  return <>
    <div className="m-ranges m-tabs">{[15, 25, 40].map(n => <button key={n} aria-pressed={n === minutes} onClick={() => setMinutes(n)}>{n} min</button>)}</div>
    <h2>{Math.ceil(seconds/60)} min planned</h2>
    {queue.map(({ name, estimate, fits }) => <Line key={name} icon={fits ? CheckCircle2 : Circle} title={name} value={fits ? Math.ceil(estimate/60)+' min' : 'Defer'}/>)}
    <p className="ft-note">{seconds > minutes*60 && 'The active exercise exceeds this budget. '}Estimate includes 40 seconds per set and prescribed rests. This preview keeps your current exercise and leaves the template unchanged.</p>
  </>
}

function Segments({ draft }) {
  return <div className="ft-segments" aria-hidden="true">
    {draft.exercises.map((move, i) => {
      const logged = forMove(draft, move).length
      const total = prescription(move).count
      return <i key={i} className={logged >= total ? 'done' : i === draft.cursor ? 'now' : ''}>
        <span style={{ transform: `scaleX(${Math.min(1, logged / total)})` }}/>
      </i>
    })}
  </div>
}

export default function WorkoutLive({ draft, save, sessions, preferences, candidates, gym, minimize, finish, discard, failed, retry }) {
  const phone = usePhone()
  const [expanded, expand] = useState(false)
  const [sheet, show] = useState(null)
  const [detailPage, setDetailPage] = useState()
  function openDetails(page) {
    setDetailPage(page)
    show('Exercise details')
  }
  const [error, warn] = useState('')
  const { exercises, cursor, editing, restUntil, input, sets } = draft
  const move = exercises[cursor]
  const target = prescription(move)
  const records = forMove(draft, move)
  const past = sessions.filter(s => s.date < draft.date)
  const history = matchingHistory(past, draft.programId, move)
  const weightHistory = matchingHistory(past, draft.programId, move, { allRanges:true })
  const previous = history[0]?.sets ?? []
  const index = editing ? records.findIndex(s => s.id === editing) : records.length
  const edited = records[index]
  const { ready, optional } = progressEvidence(history,move)
  const extras = (draft.extras ?? []).filter(s=>s.exercise===move.name)
  const done = index >= target.count
  const activeRow = useRef(null)
  useLayoutEffect(() => {
    if (!restUntil) activeRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [cursor, index, restUntil])
  const fallback = previous[index] ?? previous.at(-1)
  const own = records.at(-1)
  const kg = input.kg ?? edited?.kg ?? own?.kg ?? move.plannedKg ?? fallback?.kg ?? (move.convention === 'Bodyweight' ? 0 : '')
  const reps = input.reps ?? edited?.reps ?? fallback?.reps ?? target.min
  const update = patch => save({ ...draft, ...patch })
  const inputChange = patch => { warn(''); update({ input: { ...input, ...patch } }) }
  const incomplete = exercises.findIndex(e => forMove(draft, e).length < prescription(e).count)
  const count = exercises.reduce((sum,e) => sum + prescription(e).count, 0)
  const completed = exercises.filter(e => forMove(draft,e).length === prescription(e).count).length
  const select = i => {
    if (cursor !== i) save(selectExercise(draft, i))
    show(null)
    warn('')
  }
  const setMove = next => {
    const replacing = next.name !== move.name && supersetPartner(draft) >= 0
    update({ exercises: exercises.map((e,i) => i === cursor ? next : e), input: {}, editing: null,
      ...(replacing ? {superset:null, roundStartedBy:null} : {}) })
    warn('')
    show(null)
  }
  const commit = () => {
    if (input.rir && (!Number.isInteger(decimal(input.rir)) || decimal(input.rir)>10)) return warn('Enter RIR from 0 to 10 or leave blank.')
    if (!allowedExercise(move, preferences)) return show('Swap exercise')
    if (done) return incomplete === -1 ? show('Finish workout') : select(incomplete)
    const next = logSet(draft, { kg, reps, formConfirmed: edited?.formConfirmed })
    if (!next) return warn('Check the load and enter 1–500 whole reps. Zero load requires the bodyweight setting.')
    warn('')
    if (save(next) !== false && preferences.haptics !== false) {
      if (navigator.vibrate) navigator.vibrate(20)
      else tactileTap()
    }
    if (!editing && next.sets.length === count) show('Finish workout')
  }
  const reuse = done || restUntil || editing ? null : set => {
    inputChange({ kg: String(set.kg), reps: String(set.reps) })
    show(null)
  }
  const companion = <WorkoutCompanion key={JSON.stringify([move.name, move.station, move.convention, !!restUntil, records.length])}
    page={sheet ? detailPage : undefined} openDetails={sheet ? null : openDetails}
    history={weightHistory} {...{draft, sessions, records, select}} setup={() => show('Station setup')}
    reuse={reuse}/>
  const options = candidates.filter(e => !exercises.some(other => other.name === e.name) && allowedExercise(e, preferences))
  const queue = <>
    {exercises.map((e,i) => {
      const n = forMove(draft,e).length, total = prescription(e).count
      return <button className="ft-queue" key={i} data-complete={n >= total || undefined} aria-current={cursor === i ? 'step' : undefined} onClick={() => select(i)}>
        <span>{i+1}</span><b>{e.name}</b>{draft.superset?.includes(i) && <Link2 size={16} aria-label="Paired"/>}{n >= total ? <><small className="sr-only">Completed</small><CheckCircle2 size={18}/></> : n || cursor === i ? n+'/'+total : <Circle size={18}/>}
      </button>
    })}
    <Line title="Short on time?" value="Preview" icon={Clock} onClick={() => show('Time left')}/>
  </>
  const hint = <p className="ft-note">{previous.length ? <>Last · {previous.map(s=>s.kg+'×'+s.reps).join(' ')} · {ready ?
          (optional?'Optional · ':'Try ')+(move.stepKnown ? Number((previous[0].kg+move.increment).toFixed(2))+' kg' : 'smallest available increase') : 'Keep '+previous[0].kg+' kg · build reps'}</> : 'Enter baseline kg'}</p>
  const partner = supersetPartner(draft)
  const quick = quickExercise(draft)
  const link = i => { if (save(pairExercises(draft, i)) !== false) show(null) }
  const partners = exercises.flatMap((e,i) => {
    if (i === cursor || !allowedExercise(e,preferences)) return []
    const n = forMove(draft,e).length, total = prescription(e).count
    return n < total ? [{i, name:e.name, progress:n+' / '+total}] : []
  })
  const pairButton = (partner >= 0 || (records.length < target.count && partners.length > 0 && allowedExercise(move,preferences))) &&
    <button className="focus-pair" aria-pressed={partner >= 0} onClick={() => show('Superset')}>
      {partner >= 0 ? <Link2/> : <ArrowLeftRight/>}{partner >= 0 ? 'Superset on' : 'Superset'}
    </button>
  const shortcuts = <div className="focus-shortcuts">
    {pairButton}
    {quick >= 0 && <button onClick={() => select(quick)} aria-label={'Switch to '+exercises[quick].name}>
      {partner >= 0 && <ArrowLeftRight/>}<span>{exercises[quick].name}</span><ChevronRight/>
    </button>}
  </div>
  const notice = <>
    {failed && <button className="ft-retry" onClick={retry}>Save failed · Retry</button>}
    {error && <p role="alert">{error}</p>}
    {phone && !allowedExercise(move,preferences) && <button className="ft-danger" onClick={() => show('Swap exercise')}>Excluded exercise · Swap</button>}
  </>
  const info = <>
        <details className="ft-note">
          <summary>{move.primary || move.group} · {draft.week===1?'2–3':'1–2'} RIR · {target.rest}s</summary>
          Secondary · {move.secondary || 'None'}<br/>{move.cue} {move.notes}
          {move.photo && <img src={move.photo} alt="Private station reference" width="160"/>}
          {history.length>0 && <> <p>PR · {Math.max(...history.flatMap(h=>h.sets.map(s=>s.kg)))} kg</p>
            {history.map(h=><p key={h.id??h.date}>{h.date} · {h.sets.map(s=>s.kg+' × '+s.reps).join(' · ')}</p>)}</>}
        {phone && hint}
        </details>
        {!phone && hint}
        <button className="ft-target" onClick={() => show('Station setup')}>
          {target.count} sets × {target.min}{target.min !== target.max && '–'+target.max} reps{move.perLeg && ' per side'}
          <span><MapPin size={14}/>{move.station || 'Setup'} · {move.convention}</span>
        </button>
  </>
  const optionsForSet = <div className="set-options">
          <div className="flex gap-3 text-xs items-center flex-wrap">
            <label>RIR <input className="w-12" placeholder="–" inputMode="numeric" value={input.rir??edited?.rir??''} onChange={e=>inputChange({rir:e.target.value})}/></label>
            {!editing && <select aria-label="Set type" value={input.type??'working'} onChange={e=>inputChange({type:e.target.value})}>
              <option value="working">Working</option><option value="warmup">Warm-up</option><option value="drop">Drop</option>
            </select>}
            {extras.length>0 && <span>{extras.length} extras</span>}
            {move.perLeg && 'Log after both sides'}
          </div>
          {!editing && !draft.backdated && target.rest > 0 &&
            <Switch label={target.rest+'s auto-rest'} value={draft.autoRest} onChange={autoRest => update({ autoRest })}/>}
  </div>
  const fields = <div className="ft-steps" style={phone ? {'--digits':Math.max(digitWidth(kg),digitWidth(reps))} : undefined}>
            <Stepper focus={phone} label="kg" value={kg} step={move.increment} min={move.convention === 'Bodyweight' ? 0 : .01} onChange={kg => inputChange({ kg })}/>
            {phone && <span aria-hidden="true">×</span>}
            <Stepper focus={phone} label="reps" value={reps} step={1} min={1} onChange={reps => inputChange({ reps })}/>
          </div>
  const edit = editing ? <div className="ft-edit">
            <button onClick={() => update({ editing: null, input:{} })}>Cancel</button>
            <button onClick={() => show('Remove set')}>Remove set</button>
          </div> : null
  const extend = <button onClick={() => update({ restUntil:restUntil+15000 })} aria-label="Add 15 seconds">{phone ? '+15s' : 'Add 15 seconds'}</button>
  const specialAction = restUntil ? 'Skip rest' : editing ? 'Save correction' :
    input.type === 'warmup' ? 'Log warm-up' : input.type === 'drop' ? 'Log drop set' :
    done ? (incomplete === -1 ? 'Review workout' : 'Next exercise') : null
  const label = specialAction ?? 'Log set '+(index+1)+' of '+target.count
  const action = <button className="ft-primary" aria-label={label}
    onClick={restUntil ? () => update({ restUntil:null }) : commit}>
    {restUntil ? <SkipForward/> : <Check/>}
    <span>{phone && !specialAction ? 'Log set '+(index+1) : label}</span>
  </button>
  const navigation = exercises.length > 1 && <div className="ft-exercise-nav" data-complete={records.length >= target.count || undefined} role="group" aria-label="Exercise navigation">
          <button disabled={cursor === 0} aria-label="Previous exercise" onClick={() => select(cursor - 1)}>
            <ChevronLeft size={23}/>
          </button>
          <button aria-label={'Exercises '+(cursor+1)+' of '+exercises.length} aria-haspopup="dialog"  onClick={() => show('Session queue')}>
            {records.length >= target.count ? <CheckCircle2 size={18}/> : <List size={18}/>} Exercises <span>{cursor + 1} / {exercises.length}</span>
          </button>
          <button disabled={cursor === exercises.length - 1} aria-label="Next exercise in order" onClick={() => select(cursor + 1)}>
            <ChevronRight size={23}/>
          </button>
        </div>
  return <div className="ft-live" data-no-carousel-swipe="true">
    <aside>
      <div className="ft-brand"><BrandMark/> afd-os</div>
      <div className="ft-hero"><h1>{draft.name}</h1><p>{gym} · {exercises.length} exercises</p><Segments draft={draft}/></div>
      {queue}
    </aside>
    <section className="ft-active" inert={phone && expanded}>
      {phone ? <FocusSession {...{draft,target,index,own,show,expand,shortcuts,action,notice,done,kg,reps}}
        controls={{fields,edit,extend}} last={fallback ?? weightHistory[0]?.sets.at(-1)}/> : <>
      <header>
        <button aria-label="Minimize workout" onClick={minimize}><ChevronDown size={19}/></button>
        <button className="ft-current" aria-label="View session queue" onClick={() => show('Session queue')}>{draft.name}<ChevronDown size={17}/></button>
        {pairButton}
        <span><Timer size={18}/>{draft.backdated ? draft.date : <ClockFace since={draft.startedAt}/>}</span>
        <button onClick={() => show('Finish workout')}>Finish</button>
      </header>
      <Segments draft={draft}/>
      <div className="ft-exercise-body" key={cursor}>
        <div className="ft-lift">
          <h2 aria-live="polite"><button className="lift-details" aria-label={'Exercise details for ' + move.name} onClick={() => openDetails()}>{move.name}<ChevronDown size={17}/></button></h2>
          <button aria-label="Swap exercise" onClick={() => show('Swap exercise')}><ArrowLeftRight size={19}/></button>
        </div>
        {info}
        {!allowedExercise(move, preferences) && <p role="alert">Excluded in movement settings. Swap this exercise or choose another from the queue.</p>}
        <div className="contents">
        <div className="ft-data ft-legend"><span>Set</span><span>Previous</span><span>kg</span><span>Reps</span><Check size={18}/></div>
        {Array.from({length:target.count}, (_,i) => {
          const set = records[i], selected = i === index, prev = previous[i]
          const Tag = set ? 'button' : 'div'
          return <Tag key={i} ref={selected ? activeRow : null} data-logged={!!set || undefined} className={'ft-data'+(selected ? ' selected' : '')}
            aria-label={set ? 'Edit set '+(i+1)+', '+set.kg+' kg, '+set.reps+' reps' : undefined}
            onClick={set ? () => { warn(''); update({ editing: set.id, input: {}, restUntil: null }) } : undefined}>
            <b>{i+1}</b><span>{prev ? prev.kg+' × '+prev.reps : '—'}</span>
            <b>{selected ? kg || (kg === 0 ? 0 : '—') : set?.kg ?? '—'}</b>
            <b>{selected ? reps : set?.reps ?? '—'}</b>
            {set ? <CheckCircle2 size={20}/> : <Circle size={20}/>}
          </Tag>
        })}
        </div>
        {!phone && <div className="lift-slot" data-history={weightHistory.length > 0 || undefined}>{!sheet && companion}</div>}
      </div>
      <div className="ft-bottom">
        {notice}
        {restUntil ? <div className="ft-rest"><p>Rest remaining</p><ClockFace until={restUntil}/>{extend}</div> :
          !done && <>{optionsForSet}{fields}{edit}</>}
        {navigation}
        {action}
      </div>
    </>}
    </section>
    {phone && expanded && <WeightHistory key={JSON.stringify([cursor,move.name,move.station,move.convention])} history={weightHistory} reuse={reuse} open={expanded} onOpen={expand} details={()=>openDetails()}/>}
    {sheet && <Popup title={typeof sheet === "string" ? sheet : "Review replacement"} close={() => show(null)}>
      {sheet === 'Workout' && <>
        <Line title="Exercises" value={completed+' / '+exercises.length} onClick={() => show('Session queue')}/>
        <Line title="Set options" sub="Edit logged sets, RIR and rest" onClick={() => show('Set options')}/>
        <Line title="Exercise details" sub="Performance and technique" onClick={() => openDetails()}/>
        <Line title="Swap exercise" onClick={() => show('Swap exercise')}/>
        <Line title="Minimize workout" onClick={minimize}/>
        <button className="ft-primary" onClick={() => show('Finish workout')}>Finish</button>
      </>}
      {sheet === 'Set options' && <>
        <h2>{move.name}</h2>
        {info}
        {records.map((set,i) => <Line key={set.id} title={'Edit set '+(i+1)} value={set.kg+' kg × '+set.reps}
          onClick={() => { warn(''); update({editing:set.id, input:{}, restUntil:null}); show(null) }}/>)}
        {!done && optionsForSet}
        <button className="ft-primary" onClick={() => show(null)}>Done</button>
      </>}
      {sheet === 'Superset' && <>
        <h2>Pair with {move.name}</h2>
        <p className="ft-note">Alternate lifts after each working set. Rest after both.</p>
        {partners.map(({i,name,progress}) =>
          <Line key={i} title={name} value={i===partner?'Paired':progress} onClick={() => i===partner ? show(null) : link(i)}/>)}
        {draft.superset && <button className="ft-soft" onClick={() => link(null)}>End superset</button>}
      </>}
      {sheet === 'Session queue' && <>
        <p className="ft-note">{gym} · Leave 1–2 reps in reserve</p>
        {queue}
      </>}
      {sheet === 'Exercise details' && <>
        <h2>{move.name}</h2>
        {companion}
      </>}
      {sheet === 'Time left' && <TimeBudget draft={draft}/>}
      {sheet === 'Station setup' && <StationForm exercise={move} locked={records.length > 0} save={setMove}/>}
      {sheet === 'Swap exercise' && <>
        <p className="ft-note">{records.length ? 'Logged sets keep their original exercise. Choose the next exercise from the queue.' : 'Session only · '+gym+'. Check the equipment and movement before switching. The new lift starts without a load.'}</p>
        {!records.length && canConfirmMachine(draft.programId,move) &&
          <Line title="Confirm hip thrust machine is available" sub="Heartcore Beirut" onClick={() => show(withSubstitution(move, 'Machine Hip Thrust'))}/>}
        {!records.length && options.map(e => <Line title={e.name} key={e.name} sub={[e.sets, e.reference].filter(Boolean).join(' · ')} onClick={() => show(e)}/>)}
        {!records.length && !options.length && <p>No eligible replacements. Try the session queue.</p>}
        <button className="ft-soft" onClick={() => show('Session queue')}>Session queue</button>
      </>}
      {typeof sheet === 'object' && <StationForm exercise={{...sheet, slotId:move.slotId, plannedKg:null}} save={setMove}/>}
      {sheet === 'Finish workout' && <>
        <h2>{sets.length} working {sets.length === 1 ? 'set' : 'sets'}</h2>
        <p>{draft.name} · {gym} · {draft.date}</p>
        <Line title="Complete exercises" value={completed+' / '+exercises.length}/>
        <Line title="Sets left unlogged" value={count-sets.length}/>
        <p className="ft-note">Only logged sets enter history. Unfinished exercises stay blank.</p>
        {!!sets.length && <Switch label="Good form on all logged sets" value={sets.every(s => s.formConfirmed)}
          onChange={formConfirmed => update({ sets: sets.map(s => ({ ...s, formConfirmed })) })}/>}
        {!!sets.length && <button className="ft-primary" disabled={failed} onClick={finish}>Save logged sets</button>}
        {failed && <button className="ft-soft" onClick={retry}>Save failed · Retry</button>}
        <button className="ft-soft" onClick={() => show(null)}>Keep training</button>
        <button className="ft-danger" onClick={() => show('Discard draft?')}>Discard draft</button>
      </>}
      {sheet === 'Remove set' && <>
        <p>Remove set {index+1} from {move.name}?</p>
        <button className="ft-danger" onClick={() => {update({sets:sets.filter(s => s.id !== editing), editing:null, input:{}});show(null)}}>Remove set</button>
      </>}
      {sheet === 'Discard draft?' && <>
        <p>This clears the active workout and its {sets.length} unsaved sets. Earlier sessions stay unchanged.</p>
        <button className="ft-danger" onClick={discard}>Discard workout</button>
      </>}
    </Popup>}
  </div>
}
