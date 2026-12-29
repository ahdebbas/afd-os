import TodayCards from './mobile/TodayCards'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, BookOpen, ChevronDown, CircleHelp, Flame, SlidersHorizontal, UtensilsCrossed, WalletCards, Plus, Calendar, Dumbbell, Scale, ChevronRight } from 'lucide-react'
import { TARGETS, FINANCE, reconcileFinance } from './data'
import { useInbodyReadings } from './useInbodyReadings'
import { DEFAULT_CASH_PULSE } from './cashPulse'
import { formatUsd } from './currency'
import { dateKey } from './dates'
import { useClock, usePersistentState, useSaveStatus } from './hooks'
import { HOME_GOALS, applyGoalEdit, nutritionTargets, parseHomeGoals } from './homeGoals'
import { bodyFatGoal, cashBufferGoal, daylineWorkout, liquidCapital, portfolioSignal, proteinGoal, weeklyTrainingGoal } from './homeInsights'
import { useHomeGoals } from './useHomeGoals'
import { useFood } from './store'
import { isFreshCycle } from './whoopEnergy'
import { WhoopEnergyPanel } from './whoopInsights'
import { useQuotes, useQuotesMeta } from './quotes'
import { useWorkoutPrograms } from './useWorkoutPrograms'
import { sessionProgramId, WORKOUT_GYMS } from './workoutPrograms'
import { useWorkoutProgress, useWorkoutSwaps } from './useWorkoutExercises'
import { validDraft, formatClock } from './workoutSession'
import { dailyForecast } from './cashForecast'
import { brokerCash } from './financeLedger'
import { shiftDay, weightSeries, movingAverage } from './mobile/trends'
import { homePriority, isComplete } from './mobile/day'
import { useReminders, useMoneyPrivacy } from './mobile/Preferences'
import { CloseDay, WeeklyReview, Evidence } from './mobile/Review'
import { MealPicker } from './FoodActions'
import { useOs } from './os'
import WorkoutGymSelector from './WorkoutGymSelector'
import { Sheet } from './ui'
import './trajectoryHome.css'
import { Chart, Nutrition, WeighIn } from './mobile/Widgets'

const EMPTY_SESSIONS = []
const dash = '\u2014'
const shortDate = value => {
  if (!value) return 'Date unavailable'
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value)
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date unavailable'
}
const percent = value => `${value.toFixed(1)}%`
const cashAmount = value => formatUsd(value, Number.isInteger(value) ? 0 : 2)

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

function GoalEditor({ goals, onSave, hidden }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(Object.entries(goals).map(([key, value]) => [key, value ?? ''])))
  const [error, setError] = useState(null)
  const submit = event => {
    event.preventDefault()
    const result = parseHomeGoals(draft)
    if (result.error) { setError(result.error); return }
    onSave(result.goals)
  }
  const draftKcal = Number(draft.kcal)
  const draftProtein = Number(draft.protein)
  const automatic = nutritionTargets({ kcal: draftKcal > 0 ? draftKcal : undefined, protein: draftProtein > 0 ? draftProtein : undefined })
  return (
    <form className="trajectory-form" onSubmit={submit}>
      <p className="trajectory-copy">These targets are shared with Food and Fitness. Your main goal stays pinned until you change it.</p>
      {[
        { key: 'fatPct', label: 'Body fat target (%)', min: 5, max: 40, step: .1 },
        { key: 'weeklyWorkouts', label: 'Workouts per week', min: 1, max: 7, step: 1 },
        { key: 'kcal', label: 'Daily calories (kcal)', min: 1, max: 20000, step: 1 },
        { key: 'protein', label: 'Daily protein (g)', min: 1, max: 500, step: 1 },
        { key: 'carbs', label: 'Daily carbs (g, optional)', min: 1, max: 1000, step: 1, optional: true, placeholder: `Automatic · ${automatic.carbs} g` },
        { key: 'fat', label: 'Daily fat (g, optional)', min: 1, max: 1000, step: 1, optional: true, placeholder: `Automatic · ${automatic.fat} g` },
        { key: 'cashBuffer', label: 'Cash buffer (USD, optional)', min: 1, max: 10_000_000, step: 1, optional: true },
      ].filter(field=>!hidden || field.key!=='cashBuffer').map(field => (
        <label className="trajectory-field" key={field.key}>
          <span>{field.label}</span>
          <input type="number" inputMode={field.step === 1 ? 'numeric' : 'decimal'} min={field.min} max={field.max} step={field.step}
            required={!field.optional} placeholder={field.placeholder} value={draft[field.key]}
            onChange={event => { setError(null); setDraft(previous => ({ ...previous, [field.key]: event.target.value })) }} />
        </label>
      ))}
      <p className="trajectory-copy">Leave carbs or fat blank to scale them with your calories after protein.</p>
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
      <p className="trajectory-copy">Saved cash plus securities, excluding property. {capital.separate ? 'Brokerage cash is separate.' : 'The original cash snapshot is assumed to include brokerage cash.'}</p>
      <div className="trajectory-fact">
        <span>Liquid capital</span>
        <strong>{capital.available ? cashAmount(capital.total) : 'Unavailable'}</strong>
      </div>
      <div className="trajectory-fact"><span>Saved cash</span><strong>{cash.available ? cashAmount(cash.current) : 'Not recorded'}</strong></div>
      {capital.separate && <div className="trajectory-fact"><span>Brokerage cash</span><strong>{cashAmount(capital.broker)}</strong></div>}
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
        {portfolio.positions.map((position,i) => (
          <div key={position.ticker + i}>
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

function RestRemaining({until}) {
  const [now,setNow]=useState(()=>Date.now())
  useEffect(()=>{
    let id
    const update=()=>{
      clearTimeout(id)
      if (document.hidden) return
      const at=Date.now()
      setNow(at)
      if (at<until) id=setTimeout(update,1000)
    }
    document.addEventListener('visibilitychange',update)
    id=setTimeout(update,1000)
    return ()=>{clearTimeout(id);document.removeEventListener('visibilitychange',update)}
  },[until])
  return now<until ? ' · Rest '+formatClock(Math.ceil((until-now)/1000)) : null
}

export default function TrajectoryHome({ active, goTo, whoop, onOpenSettings }) {
  const {failed, conflicts} = useSaveStatus()
  const [prefs] = useReminders()
  const [pendingDraft] = usePersistentState('afd-live-workout',null,d=>d == null || validDraft(d))
  const [weights] = usePersistentState('afd-weigh-ins',EMPTY_SESSIONS,Array.isArray)
  const os = useOs()
  const now = useClock()
  const today = dateKey(now)
  const [home, setHome] = useHomeGoals()
  const { goals, mainGoal } = home
  const { entries, totals, coverage, targets } = useFood()
  const [hidden, setHidden] = useMoneyPrivacy()
  const [weigh, setWeigh] = useState(false)
  const [sessions] = usePersistentState('afd-sessions', EMPTY_SESSIONS, Array.isArray)
  const draft = pendingDraft && !sessions.some(s=>s.id===pendingDraft.id) ? pendingDraft : null
  const [progress] = useWorkoutProgress()
  const [swaps] = useWorkoutSwaps()
  const [inbody] = useInbodyReadings()
  const [savedCash] = usePersistentState('afd-cash-pulse', DEFAULT_CASH_PULSE)
  const [savedFinance] = usePersistentState('afd-finance', FINANCE)
  const session = sessions.find(item => item.date === today)
  const { program, legacyProgram, programId, setActiveProgramId } =
    useWorkoutPrograms(draft?.programId ?? sessionProgramId(session))
  const quotes = useQuotes()
  const quoteMeta = useQuotesMeta()
  const [sheet, setSheet] = useState(null)
  const [notice, setNotice] = useState('')

  const body = bodyFatGoal(inbody, goals.fatPct, now)
  const training = weeklyTrainingGoal(sessions, goals.weeklyWorkouts, now)
  const protein = proteinGoal(entries, goals.protein)
  const cash = cashBufferGoal(savedCash, goals.cashBuffer, now)
  const portfolio = portfolioSignal(reconcileFinance(savedFinance), quotes, quoteMeta)
  const separate = savedCash.scope === 'outside'
  const broker = separate ? brokerCash(reconcileFinance(savedFinance)) : 0
  const cashValue = cash.available ? cash.current + broker : null
  const capital = { ...liquidCapital({ ...cash, current:cashValue }, portfolio), separate, broker }
  const forecast = dailyForecast(savedCash,goals.cashBuffer,now)
  const workout = daylineWorkout({ date: today, programId, program, legacyProgram, sessions, session, progress, swaps })
  const upcoming = session && !draft
    ? daylineWorkout({ date: today, programId, program, legacyProgram, sessions, progress: {}, swaps })
    : workout
  const payment = forecast.next
  const scale = weightSeries([], weights, today)
  const recent = movingAverage(scale).filter(p=>p.date>=shiftDay(today,-29))
  const latest = scale.at(-1)
  const hour = now.getHours()
  const goal = mainGoal === 'body' ? body : mainGoal === 'training' ? training : cash
  const label = HOME_GOALS.find(item => item.id === mainGoal).label
  const gym = WORKOUT_GYMS.find(item => item.id === programId)
  const gymLabel = session && !session.programId ? 'Unknown location' : gym?.label
  const navigate = (destination, section, logged) => {
    setSheet(null)
    if (destination === 'food') {
      window.dispatchEvent(new CustomEvent('afd-open-food', { detail: section }))
    }
    if (destination === 'fitness') {
      const selected = ['workout','live'].includes(section) && workout && !session
        ? { day: workout.day, programId, activeIdx: workout.suggested } : undefined
      window.dispatchEvent(new CustomEvent('afd-open-fitness', { detail: { date: logged?.date ?? today, sessionId: logged?.id, section, workout: selected } }))
    }
    if (['cash','finance'].includes(destination) && section) window.dispatchEvent(new CustomEvent('afd-'+destination,{detail:{view:section}}))
    goTo(destination)
  }
  const openMeal = () => protein.invalid ? navigate('food') : setSheet('meal')
  const closed = isComplete(entries,coverage[today])
  const inHours = hour >= 7 && now.toTimeString().slice(0,5) < prefs.quiet
  const urgent = !hidden && prefs.bills && inHours && forecast.firstBreach && forecast.firstBreach <= shiftDay(today,1)
  const priority = homePriority({draft, failed:failed.length || conflicts.length, urgent, hour, trained:session,
    closed:closed || !prefs.evening || !inHours, targetReached:training.complete, hasFood:entries.length})
  const start = () => navigate('fitness', draft || (!session && priority === 'train' && !sheet) ? 'live' : 'workout')
  const openWeight = () => { setSheet(null); setWeigh(true) }
  const money = value => hidden ? '••••' : value == null ? '—' : cashAmount(value)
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
      : whoop.kcal == null ? 'Waiting for WHOOP data' : isFreshCycle(whoop,now) ? 'Cycle since '+shortDate(whoop.start) : 'Previous reading'
  const sheetTitle = {progress:'Goals and energy',gym:'Workout gym',nutrition:'Nutrition today',weight:'Body weight',review:'Weekly review',add:'Quick add',settings:'Your targets',capital:'Liquid capital',
    brief:'Morning briefing',evening:'Evening review',evidence:'Evidence',meal:'Log a meal'}[sheet] || 'About this goal'
  const lastWeek = (savedCash.journal || []).filter(e=>e.kind==='paid' && !e.reversedAt && e.item?.type!=='income' &&
    e.date>=shiftDay(training.weekStart,-7) && e.date<training.weekStart).map(e=>e.item)
  const progressPanel = <>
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
        {hidden && mainGoal === 'cash' ? <button className="hm-link" id="home-main-kpi" onClick={() => setHidden(false)}>Show balances to review cash</button> : <>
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
        </>}
      </section>
      <details className="trajectory-energy hm-energy">
        <summary><Flame size={18} aria-hidden="true" /><strong>Energy</strong><span>{energyStatus}</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <div className="hm-energy-content"><WhoopEnergyPanel whoop={whoop} eaten={totals.kcal} protein={totals.protein} compact /></div>
      </details>
  </>
  return (
    <div className="trajectory-home">
      <TodayCards {...{now,today,onOpenSettings,priority,training,workout,upcoming,sessions,session,draft,gymLabel,gym,
        protein,entries,totals,targets,latest,recent,capital,hidden,setHidden,cash,forecast,
        setSheet,navigate,openMeal,openWeight}}
        rest={active && draft?.restUntil>0 && <RestRemaining until={draft.restUntil}/>}/>
      <WeighIn onClose={weigh ? () => setWeigh(false) : null}/>
      <span className="sr-only" role="status">{notice}</span>
      {sheet && createPortal(
        <div className="trajectory-theme trajectory-dialog dayline-dialog">
          <Sheet key={sheet} open onClose={() => setSheet(null)} title={sheetTitle}>
            {sheet === 'progress' && <div className="hm day-side">{progressPanel}</div>}
            {sheet === 'gym' && <WorkoutGymSelector value={programId} onChange={id=>{setActiveProgramId(id);setSheet(null)}}/>}
            {sheet === 'nutrition' && <div className="day-review">
              <Nutrition summary entries={entries} totals={totals}/>
              <button className="day-line" onClick={()=>navigate('food')}>View food log<ChevronRight/></button>
              <button className="day-primary" onClick={openMeal}><Plus size={18}/>Log meal</button>
            </div>}
            {sheet === 'weight' && <div className="day-review">
              <strong className="m-value">{latest?.value} kg</strong>
              <p>Last 30 days · 7-day average</p>
              <Chart points={recent}/>
              <button className="day-line" onClick={openWeight}><Scale/>Weigh in<ChevronRight/></button>
              <button className="day-line" onClick={()=>navigate('fitness','progress')}>View progress<ChevronRight/></button>
            </div>}
            {sheet === 'add' && <div className="m-menu">
              <button onClick={openMeal}><UtensilsCrossed/>Log a meal</button>
              <button onClick={openWeight}><Scale/>Weigh in</button>
              <button onClick={start}><Dumbbell/>{session ? 'Review workout' : 'Open workout'}</button>
              <button onClick={()=>navigate('cash','entry')}><WalletCards/>Plan payment or income</button>
              <button onClick={()=>navigate('finance','trade')}><Plus/>Portfolio contribution</button>
              <button onClick={()=>setSheet('brief')}><Calendar/>Morning briefing</button>
              <button onClick={()=>setSheet('evening')}><BookOpen/>{closed?'Food log complete':'Evening review'}</button>
              <button onClick={()=>setSheet('progress')}><Flame/>Goals and energy</button>
              <button onClick={()=>setSheet('settings')}><SlidersHorizontal/>My goals</button>
            </div>}
            {sheet === 'review' && <WeeklyReview {...{training, sessions, weights, navigate, hidden}} open={setSheet} payments={lastWeek}/>}
            {sheet === 'evidence' && <Evidence {...{sessions, weights,today}} onNavigate={navigate}/>}
            {sheet === 'evening' && <CloseDay {...{today,navigate}} trained={session} close={()=>setSheet(null)}/>}
            {sheet === 'brief' && <div className="day-review">
              <h2>{training.remaining ? training.remaining+' training days left' : 'Training goal reached'}</h2>
              <p>{training.current} of {training.target} logged since Monday. {gymLabel} · {workout?.name}</p>
              <button className="day-line" onClick={start}><Dumbbell/><span>{session?'View workout':'Open workout'}</span><ChevronRight/></button>
              <button className="day-line" onClick={openWeight}><Scale/><span>{weights.some(w=>w.date===today)?'Review weight':'Weigh in'}</span><ChevronRight/></button>
              <button className="day-line" onClick={openMeal}><UtensilsCrossed/><span>{entries.length ? totals.protein+' / '+targets.protein+' g protein logged' : 'Log breakfast'}</span><ChevronRight/></button>
              {payment && <button className="day-line day-folded-payment" onClick={()=>navigate('cash','next')}><Calendar/><span>{hidden?'Next bill':payment.name}<small>{shortDate(payment.dueDate)}</small></span>{money(payment.amount)}</button>}
              <p>{energyStatus}. Check Energy for measurement dates.</p>
              <button className="day-line" onClick={()=>setSheet('settings')}>Review targets<ChevronRight/></button>
            </div>}
            {sheet === 'settings' && <GoalEditor hidden={hidden} goals={{kcal:TARGETS.kcal,carbs:null,fat:null,...goals}} onSave={nextGoals => {
              const saved = setHome(previous => applyGoalEdit(previous, nextGoals, today))
              if (saved !== false) { setNotice('Targets saved'); os.announce('Targets saved'); setSheet(null) }
            }} />}
            {sheet === 'capital' && <CapitalDetails capital={capital} cash={cash} portfolio={portfolio} onNavigate={navigate} />}
            {sheet === 'meal' && <div className="hm-sheet-body">
              <MealPicker day={today} onLogged={() => setSheet(null)} />
              <button type="button" className="trajectory-primary" onClick={()=>navigate('food','copy')}>Copy yesterday</button>
              <button type="button" className="trajectory-secondary" onClick={() => navigate('food')}>Open Food logger</button>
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
