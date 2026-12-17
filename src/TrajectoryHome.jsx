import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Check, ChevronDown, CircleHelp, Flame, SlidersHorizontal, UtensilsCrossed, WalletCards } from 'lucide-react'
import { FINANCE, reconcileFinance } from './data'
import { useInbodyReadings } from './useInbodyReadings'
import { cashDueLabel, DEFAULT_CASH_PULSE, setPaymentCoverage } from './cashPulse'
import { formatUsd } from './currency'
import { dateKey, isDateKey } from './dates'
import { useClock, usePersistentState } from './hooks'
import { HOME_GOALS, parseHomeGoals } from './homeGoals'
import { bodyFatGoal, cashBufferGoal, daylineLead, daylineWorkout, liquidCapital, portfolioSignal, proteinGoal, weeklyTrainingGoal } from './homeInsights'
import { useHomeGoals } from './useHomeGoals'
import { useFood } from './store'
import { WhoopEnergyPanel } from './whoopInsights'
import { useQuotes, useQuotesMeta } from './quotes'
import { useWorkoutPrograms } from './useWorkoutPrograms'
import { sessionProgramId, WORKOUT_GYMS } from './workoutPrograms'
import { useWorkoutProgress, useWorkoutSwaps } from './useWorkoutExercises'
import { checkedExercises, workingWeight, workoutSnapshot } from './workoutHistory'
import { RecentMeals } from './FoodActions'
import { useOs } from './os'
import WorkoutGymSelector from './WorkoutGymSelector'
import { Sheet } from './ui'
import './trajectoryHome.css'

const EMPTY_SESSIONS = []
const dash = '\u2014'
const shortDate = value => {
  if (!value) return 'Date unavailable'
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value)
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date unavailable'
}
const percent = value => `${value.toFixed(1)}%`
const cashAmount = value => formatUsd(value, Number.isInteger(value) ? 0 : 2)

export function WorkoutTape({ workout }) {
  const { exercises, checked, completed, next } = workout
  return <figure className="hm-tape">
    {exercises.length <= 12 ? <div className="hm-tape-columns" aria-hidden="true">
      {exercises.map((exercise, index) => {
        const sets = Math.max(1, Math.min(5, Number.parseInt(exercise.sets, 10) || 1))
        return <span key={index} data-state={checked.includes(exercise.name) ? 'done' : exercise === next ? 'next' : 'todo'}>
          {Array.from({ length: sets }, (_, set) => <i key={set} />)}
        </span>
      })}
    </div> : <ProgressBar progress={completed / exercises.length} />}
    <figcaption><strong>{completed} / {exercises.length}</strong><span>exercises done</span></figcaption>
  </figure>
}

function TrainingWeek({ training, today }) {
  const monday = new Date(`${training.weekStart}T12:00:00`)
  return <section className="hm-week" aria-label="Training this week">
    <h3>Training this week</h3>
    <p><strong>{training.current} of {training.target}</strong> workout days</p>
    <ol aria-label="Monday through Sunday">
      {Array.from({ length: 7 }, (_, index) => {
        const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index, 12)
        const date = dateKey(day)
        const logged = training.loggedDays.has(date)
        return <li key={date} aria-current={date === today ? 'date' : undefined} data-logged={logged}>
          <span aria-hidden="true">{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
          <span className="sr-only">{day.toLocaleDateString('en-US', { weekday: 'long' })}{logged ? ': workout logged' : ''}</span>
          <i aria-hidden="true" />
        </li>
      })}
    </ol>
  </section>
}

function DaylineRow({ icon: Icon, title, caption, label, onClick, dialog, done }) {
  return <div className="hm-stop" data-done={done || undefined}>
    <span className="hm-stop-icon"><Icon size={17} aria-hidden="true" /></span>
    <div><h3>{title}</h3><p className="hm-muted">{caption}</p></div>
    <button className="hm-row-action" type="button" onClick={onClick} aria-haspopup={dialog ? 'dialog' : undefined}>{label}</button>
  </div>
}

function MoneyValue({ value, className = '' }) {
  const formatted = cashAmount(value)
  const [whole, fraction] = formatted.replace(/^USD\s*/, '').split('.')
  return (
    <span className={`trajectory-money ${className}`} role="text" aria-label={formatted}
      style={{ '--money-chars': whole.length + (fraction ? (fraction.length + 1) * .55 : 0) }}>
      <span className="trajectory-money-currency" aria-hidden="true">USD</span>
      <span className="trajectory-money-number" aria-hidden="true">{whole}{fraction && <small>.{fraction}</small>}</span>
    </span>
  )
}

function GoalEditor({ goals, onSave }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(Object.entries(goals).map(([key, value]) => [key, value ?? ''])))
  const [error, setError] = useState(null)
  const submit = event => {
    event.preventDefault()
    const result = parseHomeGoals(draft)
    if (result.error) { setError(result.error); return }
    onSave(result.goals)
  }
  return (
    <form className="trajectory-form" onSubmit={submit}>
      <p className="trajectory-copy">These targets are shared with Food and Fitness. Your main goal stays pinned until you change it.</p>
      {[
        { key: 'fatPct', label: 'Body fat target (%)', min: 5, max: 40, step: .1 },
        { key: 'weeklyWorkouts', label: 'Workouts per week', min: 1, max: 7, step: 1 },
        { key: 'protein', label: 'Daily protein (g)', min: 1, max: 500, step: 1 },
        { key: 'cashBuffer', label: 'Cash buffer (USD, optional)', min: 1, max: 10_000_000, step: 1 },
      ].map(field => (
        <label className="trajectory-field" key={field.key}>
          <span>{field.label}</span>
          <input type="number" inputMode={field.step === 1 ? 'numeric' : 'decimal'} min={field.min} max={field.max} step={field.step}
            required={field.key !== 'cashBuffer'} value={draft[field.key]}
            onChange={event => { setError(null); setDraft(previous => ({ ...previous, [field.key]: event.target.value })) }} />
        </label>
      ))}
      <p className="trajectory-copy">Cash uses the last balance you saved in Cash, before planned payments. Leave its target blank to keep it unset.</p>
      {error && <p className="trajectory-error" role="alert">{error}</p>}
      <button className="trajectory-primary" type="submit">Save targets <ArrowRight size={17} aria-hidden="true" /></button>
    </form>
  )
}

function ProgressBar({ progress }) {
  return <div className={`trajectory-bar ${progress == null ? 'trajectory-bar-unknown' : ''}`} aria-hidden="true">
    {progress != null && <span style={{ transform: `scaleX(${progress})` }} />}
  </div>
}

function GoalValue({ mainGoal, goal }) {
  const progress = goal.progress
  const value = mainGoal === 'body' ? goal.available ? goal.current.toFixed(1) : dash
    : mainGoal === 'training' ? goal.complete ? 'Complete' : String(goal.remaining)
      : !goal.configured ? 'Set target' : !goal.available ? dash : goal.complete ? 'Covered' : cashAmount(goal.remaining).replace(/^USD\s*/, '')
  const target = mainGoal === 'body' ? percent(goal.target)
    : mainGoal === 'training' ? `${goal.target} sessions / week`
      : goal.configured ? formatUsd(goal.target) : 'Not set'
  const description = mainGoal === 'body'
    ? goal.available ? `${percent(goal.current)} body fat, target ${target}, as of ${shortDate(goal.latestDate)}.` : `No body-fat reading. Target ${target}.`
    : mainGoal === 'training' ? `${goal.current} of ${goal.target} sessions logged this week.`
      : `${goal.available ? cashAmount(goal.current) : 'Cash balance unavailable'}. Target ${target}.`
  if (mainGoal === 'cash') return (
    <div className="trajectory-cash-goal" role="img" aria-label={description}>
      <div className="trajectory-cash-copy" aria-hidden="true">
        {goal.configured && goal.available && !goal.complete
          ? <MoneyValue value={goal.remaining} className="trajectory-cash-value" />
          : <div className="trajectory-cash-value trajectory-cash-unavailable">{value}</div>}
        <div className="trajectory-cash-target"><span>Buffer target</span><strong>{target}</strong></div>
        <ProgressBar progress={progress} />
      </div>
    </div>
  )
  return (
    <div className="hm-goal-value" role="img" aria-label={description}>
      <div aria-hidden="true">
        <div className="hm-goal-number">
          {value}{mainGoal === 'body' && goal.available && <small>%</small>}
          {mainGoal === 'training' && !goal.complete && <small> sessions left</small>}
        </div>
        <div className="hm-goal-target">Target <strong>{target}</strong></div>
        <ProgressBar progress={progress} />
      </div>
    </div>
  )
}

function CapitalDetails({ capital, cash, portfolio, onNavigate }) {
  return (
    <div className="trajectory-details">
      <p className="trajectory-copy">Your saved cash balance plus direct stocks and ETFs, excluding property. Include any brokerage cash in your Cash snapshot; USD holdings are not added separately.</p>
      <div className="trajectory-fact">
        <span>Liquid capital</span>
        <strong>{capital.available ? cashAmount(capital.total) : 'Unavailable'}</strong>
      </div>
      <div className="trajectory-fact"><span>Saved cash</span><strong>{cash.available ? cashAmount(cash.current) : 'Not recorded'}</strong></div>
      <p className="trajectory-copy">{cash.available
        ? `Saved ${shortDate(cash.asOf)}${cash.stale ? ' \u00b7 needs updating' : ''}. This is a manual balance before planned payments, not a bank feed.`
        : 'Save or correct your dated balance in Cash to calculate the total.'}</p>
      <div className="trajectory-fact">
        <span>{portfolio.missingCount ? 'Valued investments (partial)' : 'Stocks / ETFs'}</span>
        <strong>{cashAmount(portfolio.total)}</strong>
      </div>
      {portfolio.missingCount > 0 && <p className="trajectory-error" role="alert">{portfolio.missingCount} holding(s) cannot be valued. The capital total and concentration are unavailable until their values are updated in Finance.</p>}
      {portfolio.available && <p className="trajectory-copy">{portfolio.headline}</p>}
      <div className="trajectory-holdings">
        {portfolio.positions.map(position => (
          <div key={position.ticker}>
            <div className="trajectory-holding-heading"><strong>{position.ticker}</strong><span>{formatUsd(position.value)}</span></div>
            <p className="trajectory-copy">{position.name}</p>
            <ProgressBar progress={portfolio.available ? position.value / portfolio.total : null} />
            <p className="trajectory-source">
              {portfolio.available && `${(position.value / portfolio.total * 100).toFixed(1)}% \u00b7 `}
              {position.source === 'quotes' ? portfolio.quotesFresh ? 'Price synced' : 'Cached price synced' : 'Recorded value'}
              {' \u00b7 '}{shortDate(position.asOf)}
            </p>
          </div>
        ))}
      </div>
      {!portfolio.positions.length && <p className="trajectory-copy">No valued securities to compare.</p>}
      <p className="trajectory-copy">Allocation compares stocks and ETFs only, without looking through ETF holdings. Values may have different source dates. Calculated locally, not an AI insight or performance forecast.</p>
      <button type="button" className="trajectory-primary" onClick={() => onNavigate('finance')}>Open Finance <ArrowRight size={17} aria-hidden="true" /></button>
      <button type="button" className="trajectory-secondary" onClick={() => onNavigate('cash')}>{!cash.available || cash.stale ? 'Update cash balance' : 'Open Cash'}</button>
    </div>
  )
}

export default function TrajectoryHome({ goTo, whoop }) {
  const homeRef = useRef(null)
  const exerciseRef = useRef(null)
  const [motionCue, setMotionCue] = useState(null)
  useLayoutEffect(() => {
    if (!motionCue) return
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (preference.matches) return
    const home = homeRef.current
    const targets = motionCue.kind === 'handoff'
      ? [home?.querySelector('.hm-lead-body'), home?.querySelector('.hm-workout-logged .hm-stop-icon')]
      : [exerciseRef.current, home?.querySelector('.hm-tape-columns [data-state="next"]')]
    const animations = targets.map((target, index) => target?.animate?.(
      index === 0 ? [{ opacity: .65, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: .55 }, { opacity: 1 }],
      { duration: motionCue.kind === 'handoff' ? 240 : 160, easing: 'cubic-bezier(.16, 1, .3, 1)' },
    ))
    const cancel = () => animations.forEach(animation => animation?.cancel())
    preference.addEventListener('change', cancel)
    return () => { preference.removeEventListener('change', cancel); cancel() }
  }, [motionCue])
  const os = useOs()
  const now = useClock()
  const today = dateKey(now)
  const [home, setHome] = useHomeGoals()
  const { goals, mainGoal } = home
  const { entries, totals } = useFood()
  const [sessions, setSessions] = usePersistentState('afd-sessions', EMPTY_SESSIONS, Array.isArray)
  const [progress, setProgress] = useWorkoutProgress()
  const [swaps] = useWorkoutSwaps()
  const [inbody] = useInbodyReadings()
  const [savedCash, setSavedCash] = usePersistentState('afd-cash-pulse', DEFAULT_CASH_PULSE)
  const [savedFinance] = usePersistentState('afd-finance', FINANCE)
  const [, setFoodDay] = usePersistentState('afd-food-day', today, isDateKey)
  const session = sessions.find(item => item.date === today)
  const { program, legacyProgram, weights, programId, activeProgramId, setActiveProgramId } =
    useWorkoutPrograms(session ? sessionProgramId(session) : undefined)
  const quotes = useQuotes()
  const quoteMeta = useQuotesMeta()
  const [sheet, setSheet] = useState(null)
  const [notice, setNotice] = useState('')

  const body = bodyFatGoal(inbody, goals.fatPct, now)
  const training = weeklyTrainingGoal(sessions, goals.weeklyWorkouts, now)
  const protein = proteinGoal(entries, goals.protein)
  const cash = cashBufferGoal(savedCash, goals.cashBuffer, now)
  const portfolio = portfolioSignal(reconcileFinance(savedFinance), quotes, quoteMeta)
  const capital = liquidCapital(cash, portfolio)
  const workout = daylineWorkout({ date: today, programId, program, legacyProgram, sessions, session, progress, swaps })
  const lead = daylineLead(training, workout, protein)
  const nextExercise = workout?.next
  const payment = cash.nextPayment
  const reviewedPayment = sheet?.payment
  const paymentUnchanged = reviewedPayment && payment?.id === reviewedPayment.id && payment.type === reviewedPayment.type &&
    payment.dueDate === reviewedPayment.dueDate && payment.amount === reviewedPayment.amount && payment.name === reviewedPayment.name
  const goal = mainGoal === 'body' ? body : mainGoal === 'training' ? training : cash
  const label = HOME_GOALS.find(item => item.id === mainGoal).label
  const gym = WORKOUT_GYMS.find(item => item.id === programId)
  const gymLabel = gym?.label ?? 'Workout gym'
  const foodStatus = protein.invalid ? 'Check the nutrition values in Food.' : protein.available
    ? `${Math.round(protein.current)} of ${protein.target} g protein logged${protein.complete ? ' · Target met' : ''}`
    : 'No meals logged yet.'

  const navigate = (destination, section) => {
    setSheet(null)
    if (destination === 'food') {
      setFoodDay(today)
      window.dispatchEvent(new Event('afd-open-food'))
    }
    if (destination === 'fitness') {
      const selected = section === 'workout' && workout && !session
        ? { day: workout.day, programId, activeIdx: workout.suggested } : undefined
      window.dispatchEvent(new CustomEvent('afd-open-fitness', { detail: { date: today, section, workout: selected } }))
    }
    goTo(destination)
  }
  const openMeal = () => protein.invalid ? navigate('food') : setSheet('meal')
  const effectiveWeight = name => workingWeight({ session, weights, sessions, name, date: today, legacyProgram })
  const nextWeight = nextExercise ? effectiveWeight(nextExercise.name) : null
  const logWorkout = () => {
    const logged = { date: today, programId, idx: workout.day, name: workout.name, ...workoutSnapshot(workout.exercises, effectiveWeight) }
    setSessions(previous => previous.some(item => item.date === today) ? previous : [...previous, logged])
    setSheet(null)
    setMotionCue({ kind: 'handoff' })
    os.announce(`Workout logged · ${workout.name}`, 'var(--acc-fit)', {
      label: 'Undo',
      onClick: () => setSessions(previous => previous.filter(item => item.date !== logged.date || JSON.stringify(item) !== JSON.stringify(logged))),
    })
  }
  const coverPayment = () => {
    setSavedCash(previous => setPaymentCoverage(previous, payment, true))
    setSheet(null)
    os.announce('Payment marked covered · Cash balance unchanged', 'var(--acc-os)', {
      label: 'Undo',
      onClick: () => setSavedCash(previous => setPaymentCoverage(previous, payment, false)),
    })
  }
  const leadTitle = lead === 'workout' ? workout.name : lead === 'food' ? (protein.invalid ? 'Review food log' : 'Log a meal')
    : training.loggedToday ? 'Logged today' : training.complete ? 'Targets met' : 'Protein target met'
  const leadCopy = lead === 'workout'
    ? nextExercise ? `${nextExercise.name} is next.${workout.completed ? ' Pick up where you left off.' : ''}`
      : 'All exercises are checked. Log the workout to count today.'
    : lead === 'food'
      ? protein.available ? `${protein.remaining} g protein to target.` : foodStatus
      : training.loggedToday ? 'Protein target met and workout logged.'
        : training.complete ? 'Protein and weekly training targets reached.' : foodStatus
  const gap = mainGoal === 'body'
    ? !body.available ? 'No body-fat reading yet' : body.complete ? 'Target reached at last check-in' : body.remaining === 0 ? 'Less than 0.1 pts to go' : `${body.remaining.toFixed(1)} pts to go`
    : mainGoal === 'training' ? training.complete ? 'Weekly target reached' : `${training.remaining} ${training.remaining === 1 ? 'session' : 'sessions'} left this week`
      : !cash.configured ? 'Choose a buffer target' : !cash.available ? 'No cash snapshot yet' : cash.complete ? 'Target covered by saved balance' : 'Still to save toward your buffer'
  const goalAction = mainGoal === 'body' ? body.available ? 'View check-ins' : 'Add a body check-in'
    : mainGoal === 'training' ? 'View training'
      : !cash.configured ? 'Set your buffer target' : !cash.available ? 'Set your cash balance' : cash.stale ? 'Update your cash snapshot' : 'Review cash'
  const openGoal = () => {
    if (mainGoal === 'cash' && !cash.configured) setSheet('settings')
    else navigate(mainGoal === 'cash' ? 'cash' : 'fitness', mainGoal === 'body' ? 'inbody' : undefined)
  }
  const energyStatus = !whoop ? 'Loading WHOOP'
    : !whoop.connected ? whoop.error ? 'WHOOP needs attention' : 'WHOOP not connected'
      : whoop.kcal == null ? 'Waiting for WHOOP data' : 'Burn and history from WHOOP'
  const sheetTitle = sheet === 'settings' ? 'Your targets'
    : sheet === 'capital' ? 'Liquid capital' : sheet === 'gym' ? 'Workout gym'
      : sheet === 'workout' ? workout?.name ?? 'Workout' : sheet === 'meal' ? 'Log a meal'
        : reviewedPayment ? 'Review payment' : 'About this goal'

  return (
    <div className="trajectory-home ios-home hm" ref={homeRef}>
      <div className="hm-page-head">
        <h1>Today</h1>
        <p><time dateTime={today}>{now.toLocaleDateString('en-US', { weekday: 'long' })}, {now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</time></p>
      </div>
      <section className="hm-today" aria-label="Today at a glance">
        <div className="hm-daily-tasks">
          <article className="hm-workout" data-lead={lead} aria-labelledby="dayline-lead">
            <div className="hm-workout-top">
              <span className="hm-lead-state">{lead === 'workout'
                ? !nextExercise ? 'Ready to log' : workout.completed ? 'Workout in progress' : 'Next workout'
                : lead === 'food' ? 'Next up' : 'Daily record'}</span>
              {lead === 'workout' && <button type="button" className="hm-gym" onClick={() => setSheet('gym')}
                aria-label={`Change workout gym, ${gymLabel}`} aria-haspopup="dialog">
                {programId === 'current' ? 'Qatar program' : gymLabel}
              </button>}
              {lead !== 'workout' && <span className="hm-lead-context">Today&apos;s log</span>}
            </div>
            <div className={`hm-lead-body${lead === 'workout' || lead === 'food' && protein.available ? ' hm-lead-with-progress' : ''}`}>
              <div><h2 id="dayline-lead">{leadTitle}</h2><p>{leadCopy}</p></div>
              {lead === 'workout' && <WorkoutTape workout={workout} />}
              {lead === 'food' && protein.available && <figure className="hm-tape hm-lead-protein">
                <div className="hm-tape-columns hm-protein-tape" aria-hidden="true">
                  {Array.from({ length: 10 }, (_, index) => <span key={index} data-state={index < Math.floor(protein.progress * 10) ? 'done' : 'todo'}><i /><i /></span>)}
                </div>
                <figcaption><strong>{Math.round(protein.current)} g</strong><span>protein logged</span></figcaption>
              </figure>}
            </div>
            <div className="hm-lead-footer">
              <button type="button" className="hm-action" aria-haspopup={lead === 'workout' || lead === 'food' && !protein.invalid ? 'dialog' : undefined}
                onClick={lead === 'workout' ? () => setSheet('workout') : lead === 'food' ? openMeal : () => navigate('food')}>
                <span>{lead === 'workout' ? !nextExercise ? 'Review workout' : workout.completed ? 'Resume workout' : 'Open workout'
                  : lead === 'food' ? protein.invalid ? 'Open Food' : 'Log a meal' : 'View food log'}</span><ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>
          </article>
          {training.loggedToday && <div className="hm-workout-logged">
            <DaylineRow icon={Check} title={workout?.name ? `${workout.name} logged` : 'Workout logged'}
              caption="Counts toward your weekly target" label="Review" done onClick={() => navigate('fitness', 'workout')} />
          </div>}
          {lead !== 'food' && <DaylineRow icon={UtensilsCrossed} title="Food today" caption={foodStatus}
            label={protein.invalid || protein.complete ? 'View food log' : 'Log a meal'} dialog={!protein.invalid && !protein.complete} done={protein.complete}
            onClick={protein.complete ? () => navigate('food') : openMeal} />}
          {payment && <DaylineRow icon={WalletCards} title={payment.name} caption={`${cashAmount(payment.amount)} · ${cashDueLabel(payment, now)}`}
            label="Review payment" dialog onClick={() => setSheet({ payment })} />}
        </div>
      </section>
      <aside className="hm-glance" aria-label="Training and money">
        <TrainingWeek training={training} today={today} />
        <section className="hm-capital trajectory-portfolio" aria-label="Financial snapshot">
          <div className="hm-section-head"><h2>Liquid capital</h2></div>
          <p className="hm-muted">Cash + stocks &amp; ETFs</p>
          <button type="button" onClick={() => setSheet('capital')} aria-label="View liquid capital breakdown" aria-haspopup="dialog" aria-expanded={sheet === 'capital'} className="trajectory-capital-link">
            {capital.available ? <MoneyValue value={capital.total} className="trajectory-capital-total" /> : <span className="trajectory-capital-total">{dash}</span>}<ArrowRight size={18} aria-hidden="true" />
          </button>
          <div className="trajectory-capital-breakdown" aria-label="Capital components">
            <button type="button" className="trajectory-capital-metric" onClick={() => navigate('cash')}>
              <span className="hm-row-name">Cash</span>
              {capital.cash != null ? <MoneyValue value={capital.cash} className="trajectory-mini-number trajectory-financial-number" /> : <span className="trajectory-mini-number">{dash}</span>}
              <ArrowRight size={14} aria-hidden="true" />
            </button>
            <button type="button" className="trajectory-capital-metric" onClick={() => navigate('finance')}>
              <span className="hm-row-name">Invested</span>
              {capital.invested != null ? <MoneyValue value={capital.invested} className="trajectory-mini-number trajectory-financial-number" /> : <span className="trajectory-mini-number">{dash}</span>}
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
          {(!cash.available || cash.stale || portfolio.missingCount > 0) && <p className="hm-warn hm-capital-note">
            {!cash.available ? 'Add a cash snapshot to complete this total' : cash.stale ? 'Cash snapshot needs updating' : 'Update investment values to complete this total'}
          </p>}
          <details className="hm-sources">
            <summary>Balance sources<ChevronDown size={14} aria-hidden="true" /></summary>
            <p className="hm-muted">{cash.available ? `Cash saved ${shortDate(cash.asOf)}. ` : 'No cash snapshot. '}{portfolio.source}. Property is excluded.</p>
          </details>
        </section>
      </aside>
      <section className="hm-hero trajectory-pinned" aria-label="Your progress" data-goal={mainGoal}>
        <div className="hm-section-head">
          <h2>Your progress</h2>
          <button type="button" className="hm-icon" onClick={() => setSheet('settings')} aria-label="Edit goals" aria-haspopup="dialog" title="Edit goals">
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="hm-goal-tabs" role="group" aria-label="Pinned goal">
          {HOME_GOALS.map(item => <button key={item.id} type="button" aria-pressed={mainGoal === item.id} aria-controls="home-main-kpi"
            onClick={() => setHome(previous => ({ ...previous, mainGoal: item.id }))}>{item.id === 'cash' ? 'Cash' : item.label}</button>)}
        </div>
        <div className="hm-goal-heading">
          <h3 id="home-main-kpi" aria-live="polite">{label}</h3>
          <button type="button" className="hm-info" onClick={() => setSheet('why')} aria-label="How this goal is calculated" aria-haspopup="dialog"><CircleHelp size={17} aria-hidden="true" /></button>
        </div>
        <GoalValue mainGoal={mainGoal} goal={goal} />
        <p className="hm-goal-status">{gap}</p>
        {mainGoal === 'body' && body.available && <p className="hm-muted">Last check-in {shortDate(body.latestDate)}</p>}
        {mainGoal === 'cash' && cash.available && (cash.overdueCount > 0 || cash.stale) && <p className="hm-warn" role="status">
          {cash.overdueCount > 0 ? `${cash.overdueCount} uncovered ${cash.overdueCount === 1 ? 'payment is' : 'payments are'} overdue` : 'Cash snapshot needs updating'}
        </p>}
        <button type="button" className="hm-link hm-goal-action" onClick={openGoal}><span>{goalAction}</span><ArrowRight size={16} aria-hidden="true" /></button>
      </section>
      <details className="trajectory-energy hm-energy">
        <summary><Flame size={18} aria-hidden="true" /><strong>Energy</strong><span>{energyStatus}</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <div className="hm-energy-content"><WhoopEnergyPanel whoop={whoop} eaten={totals.kcal} protein={totals.protein} compact /></div>
      </details>
      <span className="sr-only" role="status">{notice}</span>
      {sheet && createPortal(
        <div className="trajectory-theme trajectory-dialog dayline-dialog">
          <Sheet key={reviewedPayment ? 'payment' : sheet} open onClose={() => setSheet(null)} title={sheetTitle}>
            {sheet === 'settings' && <GoalEditor goals={goals} onSave={nextGoals => { setHome(previous => ({ ...previous, goals: nextGoals })); setNotice('Targets saved'); setSheet(null) }} />}
            {sheet === 'capital' && <CapitalDetails capital={capital} cash={cash} portfolio={portfolio} onNavigate={navigate} />}
            {sheet === 'gym' && <WorkoutGymSelector value={activeProgramId} onChange={id => { setActiveProgramId(id); setSheet(null) }} />}
            {sheet === 'workout' && <div className="hm-sheet-body">
              {session || !workout ? <p>{session ? 'This workout is already logged.' : 'No workout is available.'}</p> : <>
                <div className="hm-next-exercise" aria-live="polite">
                  <p className="hm-muted">{workout.completed} of {workout.exercises.length} exercises complete</p>
                  <h3 ref={exerciseRef}>{nextExercise?.name ?? 'Ready to log'}</h3>
                </div>
                {nextExercise ? <>
                  <p>{nextExercise.sets}{nextExercise.perLeg ? ' per leg' : ''}{nextExercise.rest ? ` · ${nextExercise.rest}s rest` : ''}</p>
                  <p className="hm-muted">{nextWeight == null ? 'No working weight saved' : `${nextWeight} kg working weight`}</p>
                  <button type="button" className="trajectory-primary" onClick={() => {
                    setProgress(previous => {
                      const checked = checkedExercises(previous, workout.key)
                      return checked.includes(nextExercise.name) ? previous : { ...previous, [workout.key]: [...checked, nextExercise.name] }
                    })
                    setMotionCue({ kind: 'exercise' })
                  }}>Mark exercise complete <Check size={17} aria-hidden="true" /></button>
                </> : <>
                  <p>Save this session to count today toward your weekly target.</p>
                  <button type="button" className="trajectory-primary" onClick={logWorkout}>Log workout <Check size={17} aria-hidden="true" /></button>
                </>}
              </>}
              <button type="button" className="trajectory-secondary" onClick={() => navigate('fitness', 'workout')}>Open full workout</button>
            </div>}
            {sheet === 'meal' && <div className="hm-sheet-body">
              <RecentMeals day={today} onLogged={() => setSheet(null)} empty={<p>No recent meals yet. Open Food to add your first meal.</p>} />
              <button type="button" className="trajectory-secondary" onClick={() => navigate('food')}>Open Food logger</button>
            </div>}
            {reviewedPayment && <div className="hm-sheet-body">
              <h3>{reviewedPayment.name}</h3>
              <p>{cashAmount(reviewedPayment.amount)} · {cashDueLabel(reviewedPayment, now)}</p>
              <p className="hm-muted">Covering this payment updates the planner. It does not pay the bill or deduct from your saved cash.</p>
              {paymentUnchanged
                ? <button type="button" className="trajectory-primary" onClick={coverPayment}>Mark covered <Check size={17} aria-hidden="true" /></button>
                : <p role="status">The next payment has changed. Open Cash to review it.</p>}
              <button type="button" className="trajectory-secondary" onClick={() => navigate('cash')}>Open Cash</button>
            </div>}
            {sheet === 'why' && <div className="trajectory-details">
              <p className="trajectory-copy">Calculated locally from your saved data. No AI-generated claims or external AI requests.</p>
              <div className="trajectory-fact"><span>Main goal</span><strong>{label}</strong></div>
              {mainGoal === 'body' && <>
                <div className="trajectory-fact"><span>Last body-fat reading</span><strong>{body.available ? `${percent(body.current)} \u00b7 ${shortDate(body.latestDate)}` : 'Not recorded'}</strong></div>
                <div className="trajectory-fact"><span>Target</span><strong>{percent(body.target)}</strong></div>
                {body.available && <p className="trajectory-copy">The progress bar shows distance closed from {percent(body.baseline)} on {shortDate(body.baselineDate)} toward {percent(body.target)}.
                  {' '}{Math.abs(body.change).toFixed(1)} percentage points {body.change >= 0 ? 'lower' : 'higher'} since that reading. It is not an estimate of today&apos;s body fat.</p>}
              </>}
              <div className="trajectory-fact"><span>Training this week</span><strong>{training.current} / {training.target}</strong></div>
              <p className="trajectory-copy">Logged workout days from Monday {shortDate(training.weekStart)} through today, across both gyms. {training.loggedToday ? 'A workout is already logged today.' : 'Opening a workout does not log it.'}</p>
              <div className="trajectory-fact"><span>Protein logged today</span><strong>{protein.available ? `${Math.round(protein.current)} / ${protein.target}g` : protein.invalid ? 'Check Food values' : 'No food logged'}</strong></div>
              {mainGoal === 'cash' && <>
                <div className="trajectory-fact"><span>Cash snapshot</span><strong>{cash.available ? `${cashAmount(cash.current)} \u00b7 ${shortDate(cash.asOf)}` : 'Not recorded'}</strong></div>
                <div className="trajectory-fact"><span>Cash target</span><strong>{cash.configured ? formatUsd(cash.target) : 'Not set'}</strong></div>
                <p className="trajectory-copy">This is your last manually saved balance, not a bank feed or spendable cash after commitments. Review planned payments in Cash. {cash.stale ? 'The snapshot is missing, invalid, or at least seven days old.' : ''}</p>
              </>}
              <button type="button" className="trajectory-secondary" onClick={() => setSheet('settings')}>Edit targets</button>
            </div>}
          </Sheet>
        </div>, document.body)}
    </div>
  )
}
