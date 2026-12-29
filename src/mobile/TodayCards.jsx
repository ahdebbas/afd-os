import { useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, ChevronDown, Eye, EyeOff, Plus, Settings, ChevronLeft, ChevronRight, Dumbbell, Scale, Utensils, WalletCards, ArrowLeftRight } from 'lucide-react'

import { cashMonth, cents } from '../cashForecast'
import BrandMark from '../BrandMark'
import { gymLabel } from '../workoutRotation'
import { isDateKey } from '../dates'
import { prescription } from '../workoutSession'
import { tactileTap } from './motion'
import { Chart, Week } from './Widgets'
import './homeDeck.css'

const covers = [
  { title:'Training', Icon:Dumbbell },
  { title:'Nutrition', Icon:Utensils },
  { title:'Weight', Icon:Scale },
  { title:'Capital', Icon:WalletCards },
  { title:'Cash Flow', Icon:ArrowLeftRight }
]
const slots = [-2,-1,0,1,2]
const coverIndex = turn => ((turn % covers.length) + covers.length) % covers.length

// The two outside slots are invisible until the user drags. Key by absolute
// position so the same photo travels through the arc even across the wrap.
function Arc({ turn, step, title, subtitle, action, onAction, onDetail }) {
  const pointer = useRef(null)
  const skipClick = useRef(false)
  const [pull,setPull] = useState(0)
  const index = coverIndex(turn)
  const down = e => {
    if (!e.isPrimary || e.button !== 0) return
    skipClick.current = false
    pointer.current = { id:e.pointerId, x:e.clientX, y:e.clientY, at:e.timeStamp, width:e.currentTarget.clientWidth }
    const target = e.target.closest('button') || e.currentTarget
    target.setPointerCapture(e.pointerId)
  }
  const move = e => {
    const start = pointer.current
    if (!start || start.id !== e.pointerId) return
    const dx = start.x - e.clientX
    if (!skipClick.current && (Math.abs(dx)<6 || Math.abs(dx)<Math.abs(start.y-e.clientY))) return
    skipClick.current = true
    setPull(Math.max(-1,Math.min(1,dx/(start.width*.47))))
  }
  const finish = e => {
    const start = pointer.current
    if (!start || start.id !== e.pointerId) return
    pointer.current = null
    const dx = start.x - e.clientX
    if (e.type==='pointerup' && skipClick.current &&
        (Math.abs(dx)>start.width*.15 || (Math.abs(dx)>14 && Math.abs(dx)/(e.timeStamp-start.at)>.4))) {
      step(Math.sign(dx))
    }
    setPull(0)
  }
  const keys = e => {
    if (!['ArrowRight','ArrowLeft'].includes(e.key)) return
    e.stopPropagation()
    e.preventDefault()
    step(e.key==='ArrowRight' ? 1 : -1)
  }
  return <section className="home-focus" aria-label="Daily highlights" aria-roledescription="carousel"
    data-no-carousel-swipe="true" onKeyDown={keys}>
    {/* Frost at 58% cooling. Apply the curve only to the cover photos. */}
    <svg width="0" height="0" aria-hidden="true" style={{position:'absolute'}}>
      <defs>
        <filter id="home-frost" colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            <feFuncR type="table" tableValues=".0058 .1804 .3956 .634 .9188"/>
            <feFuncG type="table" tableValues=".0203 .25 .5058 .7616 .9797"/>
            <feFuncB type="table" tableValues=".0551 .3312 .616 .8602 1"/>
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
    <div className="home-arc" data-moving={pull!==0 || undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      {slots.map(slot=>{
        const photo = coverIndex(turn+slot)
        const { title:name, Icon } = covers[photo]
        const position = slot - pull
        const depth = Math.abs(position)
        const outer = Math.abs(slot)>1
        return <button key={turn+slot} className="home-photo" data-cover={photo}
          aria-label={(slot?'Show ':'View ')+name} tabIndex={slot===0?0:-1} aria-hidden={outer || undefined}
          style={{'--position':position, '--depth':depth, '--fade':Math.min(1,Math.max(0,depth-1)),
            zIndex:Math.round((3-depth)*100),pointerEvents:outer?'none':undefined}}
          onClick={e=>{
            if (e.detail && skipClick.current) return
            if (slot) step(slot)
            else onDetail()
          }}>
          <span style={{opacity:Math.max(0,1-depth*2)}}><Icon size={17}/>{name}</span>
        </button>
      })}
    </div>
    <div className="home-pages">
      {covers.map(({title:name},i)=><button key={name} aria-current={i===index?'true':undefined}
        aria-label={'Go to '+name} onClick={()=>step(coverIndex(i-index+2)-2)}><span/></button>)}
    </div>
    <div className="home-caption">
      <button className="home-arrow" aria-label="Previous highlight" onClick={()=>step(-1)}><ChevronLeft/></button>
      <div aria-live="polite" aria-atomic="true">
        <div className="home-reveal" key={index}><h1>{title}</h1>{subtitle}</div>
      </div>
      <button className="home-arrow" aria-label="Next highlight" onClick={()=>step(1)}><ChevronRight/></button>
    </div>
    <button className="home-deck-action" onClick={onAction}><span key={index}>{action}</span><ArrowRight size={20}/></button>
  </section>
}

const number = value => Math.round(value).toLocaleString('en-US')
const dollars = value => '$'+value.toLocaleString('en-US',{maximumFractionDigits:2})
const shortDate = date => new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'})

function TrainingPreview({ upcoming, draft, sessions, today, navigate, setSheet, training }) {
  const moves = draft ? draft.exercises.slice(draft.cursor) : upcoming?.exercises ?? []
  const history = sessions.filter(s=>isDateKey(s?.date) && s.date<=today)
    .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5)
  return <div className="home-plan">
    <div className="home-section">
      <h2>Up next</h2>
      <button onClick={()=>setSheet('review')}>{training.current}/{training.target} this week</button>
    </div>
    <details className="home-next">
      <summary>
        <b>{draft?.name || upcoming?.name || 'Training'}</b>
        <span>{draft && 'In progress · '}{moves.length} {moves.length===1?'exercise':'exercises'}</span>
        <ChevronDown size={17}/>
      </summary>
      <ol>
        {moves.map((move,i)=>{
          const plan = prescription(move)
          const reps = plan && (plan.min===plan.max ? plan.min : plan.min+'–'+plan.max)
          return <li key={i}>
            <span>{String((draft?.cursor ?? 0)+i+1).padStart(2,'0')}</span>
            <div><b>{move.name}</b><small>{plan ? plan.count+(plan.count===1?' set × ':' sets × ')+reps+' reps' : move.sets}</small></div>
          </li>
        })}
      </ol>
    </details>
    <div className="home-section"><h2>Session history</h2>
      <button onClick={()=>navigate('fitness','history')}>View all</button>
    </div>
    {history.length ? <ul className="home-history">
      {history.map((item,i)=><li key={item.id ?? i}>
        <button onClick={()=>navigate('fitness','recap',item)}>
          <b>{item.name || 'Workout'}<small>{gymLabel(item.programId)}</small></b>
          <time dateTime={item.date}>{new Date(item.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</time>
          <ChevronRight size={16}/>
        </button>
      </li>)}
    </ul> : <p>No sessions logged yet.</p>}
  </div>
}

function Training({ training, today, setSheet, ...props }) {
  return <>
    <div className="home-week">
      <button className="home-section" aria-label="Weekly review" onClick={()=>setSheet('review')}>
        <span>This week</span>
        <strong>{training.current} of {training.target} <ArrowUpRight size={18}/></strong>
      </button>
      <Week training={training} today={today} dates/>
    </div>
    <TrainingPreview {...props} {...{training,today,setSheet}}/>
  </>
}

function Nutrition({ entries, totals, targets, navigate, setSheet }) {
  return <>
    <div className="home-section"><h2>Today</h2><span>{number(totals.kcal)} / {number(targets.kcal)} kcal</span></div>
    <button className="home-macros" onClick={()=>setSheet('nutrition')} aria-label="Nutrition today">
      {['protein','carbs','fat'].map(key=><span key={key}>
        <span>{key}</span><strong>{number(totals[key])} <small>/ {targets[key]} g</small></strong>
        <i><i style={{width:Math.min(100,100*totals[key]/targets[key])+'%'}}/></i>
      </span>)}
    </button>
    <div className="home-extra">
      {entries.length>0 && <>
        <h2>Recently logged</h2>
        {entries.slice(-3).reverse().map((item,i)=><div className="home-entry" key={item.uid ?? i}>
          <b>{item.name}</b><span>{number(item.kcal)} kcal</span>
        </div>)}
      </>}
      <button className="home-link" onClick={()=>navigate('food')}>Open food log <ArrowRight size={18}/></button>
    </div>
  </>
}

function Weight({ recent, navigate, setSheet }) {
  const measured = recent.length>1
  return <>
    <div className="home-section"><h2>Weight trend</h2><span>Last 30 days</span></div>
    {measured ? <Chart points={recent}/> :
      <div className="home-scale"><i aria-hidden="true"/><span>{recent.length ? 'One more day to start your trend' : 'Your first weigh-in sets the baseline'}</span></div>}
    <div className="home-extra">
      {measured && <div className="home-entry"><b>7-day average</b><span>{recent.at(-1).value.toFixed(1)} kg · {shortDate(recent.at(-1).date)}</span></div>}
      <button className="home-link" onClick={()=>navigate('fitness','progress')}>View progress <ArrowRight size={18}/></button>
      <button className="home-link" onClick={()=>setSheet('evidence')}>Compare strength and weight <ArrowRight size={18}/></button>
    </div>
  </>
}

function Capital({ capital, hidden, cash, navigate, setSheet }) {
  if (hidden) return <div className="home-shield"><EyeOff size={30}/>Balances hidden</div>
  const split = capital.total>0 && capital.cash>=0
  const invested = split && Math.round(100*capital.invested/capital.total)
  return <>
    <div className="home-section"><h2>Allocation</h2>
      {cash.stale && <button onClick={()=>navigate('cash')}>Update cash</button>}
    </div>
    {split && <button className="home-allocation" onClick={()=>setSheet('capital')}>
      <i><i style={{width:invested+'%'}}/></i>
      <span>Invested {invested}%</span><span>Cash {100-invested}%</span>
    </button>}
    {!split && <button className="home-link" onClick={()=>setSheet('capital')}>Check balances <ArrowRight size={18}/></button>}
    {split && <div className="home-extra">
      <div className="home-entry"><b>Invested</b><span>{dollars(capital.invested)}</span></div>
      <div className="home-entry"><b>Cash</b><span>{dollars(capital.cash)}</span></div>
      <button className="home-link" onClick={()=>navigate('finance')}>Open portfolio <ArrowRight size={18}/></button>
    </div>}
  </>
}

function CashFlow({ flow, hidden, forecast, navigate, today }) {
  if (hidden) return <div className="home-shield"><EyeOff size={30}/>Balances hidden</div>
  const largest = Math.max(flow.income,flow.expenses,1)
  return <>
    <div className="home-section"><h2>Recorded this month</h2></div>
    <button className="home-flow" onClick={()=>navigate('cash','spending')} aria-label="View monthly spending">
      {[['Money in',flow.income],['Money out',flow.expenses]].map(([label,value])=>
        <span key={label}>{label}<strong>{dollars(value)}</strong>
          <i><i style={{width:(100*value/largest)+'%'}}/></i>
        </span>)}
    </button>
    {forecast.next?.dueDate<today && <button className="home-overdue" onClick={()=>navigate('cash','next')}>
      <span>Overdue · {forecast.next.name}</span><ArrowUpRight size={16}/>
    </button>}
    <div className="home-extra">
      <h2>Payments</h2>
      {forecast.pending.slice(0,3).map(item=><button key={item.id+item.dueDate} className="home-entry"
        onClick={()=>navigate('cash','schedule')}>
        <b>{item.name}<small>{item.dueDate<today && <em>Overdue · </em>}{shortDate(item.dueDate)}</small></b>
        <span>{dollars(item.amount)}</span>
      </button>)}
      <button className="home-link" onClick={()=>navigate('cash',forecast.next?'schedule':'entry')}>
        {forecast.next?'View payments':'Plan a payment'} <ArrowRight size={18}/>
      </button>
    </div>
  </>
}

const panels = [Training,Nutrition,Weight,Capital,CashFlow]
export default function TodayCards(props) {
  const { now, onOpenSettings, priority, workout, draft, session, gymLabel, gym, rest, today,
    protein, totals, targets, latest, capital, cash, hidden, setHidden, setSheet, navigate, openMeal, openWeight } = props
  const [turn,setTurn] = useState(()=>priority==='cash' ? -1 : ['meal','evening'].includes(priority) ? 1 : 0)
  const index = coverIndex(turn)
  const Panel = panels[index]
  const step = delta => {
    if (!delta) return
    tactileTap()
    setTurn(previous=>previous+delta)
  }
  const review = session && !draft
  const kcal = Math.round(targets.kcal-totals.kcal)
  const flow = cashMonth(props.forecast.state.journal || [],today.slice(0,7))
  const net = cents(flow.income-flow.expenses)
  const recorded = flow.income>0 || flow.expenses>0
  const payments = priority==='cash' || !recorded
  const slides = [
    {
      title:draft?.name || workout?.name || 'Training',
      subtitle:draft ? <span>{gymLabel} · {draft.exercises[draft.cursor].name}{rest}</span>
        : review ? <span>Workout logged · {gymLabel}</span>
        : <button onClick={()=>setSheet('gym')}>{gymLabel} · {gym?.venue}<ChevronDown size={16}/></button>,
      action:draft ? 'Resume workout' : review ? 'Review workout' : 'Start workout',
      onAction:()=>navigate('fitness',review?'recap':'live'),
      onDetail:()=>navigate('fitness','workout')
    },
    {
      title:number(Math.abs(kcal))+' kcal '+(kcal<0?'over':'left'),
      subtitle:<span>{protein.invalid?'Check food log':protein.complete?'Protein target reached':(protein.remaining ?? protein.target)+' g protein left'}</span>,
      action:'Log meal', onAction:openMeal, onDetail:()=>setSheet('nutrition')
    },
    {
      title:latest ? latest.value+' kg' : 'First weigh-in',
      subtitle:<span>{latest ? latest.date===today?'Logged today':'Last entry · '+shortDate(latest.date) : 'Track your weight over time'}</span>,
      action:'Weigh in', onAction:openWeight, onDetail:latest ? ()=>setSheet('weight') : openWeight
    },
    {
      title:hidden?'••••':capital.available ? '$'+number(capital.total) : 'Liquid capital',
      subtitle:<button aria-label={hidden?'Reveal liquid capital':'Hide balances'} onClick={()=>setHidden(value=>!value)}>
        {hidden?'Liquid capital':!cash.available?'Add a cash balance':!capital.available?'Partial valuation':cash.stale?'Cash needs updating':'Liquid capital'}
        {hidden?<EyeOff size={17}/>:<Eye size={17}/>}
      </button>,
      action:hidden?'Show balances':cash.stale?'Update cash':'View breakdown',
      onAction:hidden ? ()=>setHidden(false) : cash.stale ? ()=>navigate('cash') : ()=>setSheet('capital'),
      onDetail:hidden ? ()=>setHidden(false) : ()=>setSheet('capital')
    },
    {
      title:hidden?'••••':recorded ? (net>0?'+':net<0?'−':'')+dollars(Math.abs(net)) : 'Cash flow',
      subtitle:<button aria-label={hidden?'Reveal cash flow':'Hide balances'} onClick={()=>setHidden(value=>!value)}>
        {hidden?'Cash flow':recorded?'Net recorded this month':'No entries this month'}
        {hidden?<EyeOff size={17}/>:<Eye size={17}/>}
      </button>,
      action:hidden?'Show balances':payments?'View schedule':'View monthly spending',
      onAction:hidden ? ()=>setHidden(false) : ()=>navigate('cash',payments?'schedule':'spending'),
      onDetail:hidden ? ()=>setHidden(false) : ()=>navigate('cash','schedule')
    }
  ]
  return <div className="home-deck" data-topic={index}>
    <header className="home-top">
      <div className="dayline-brand"><BrandMark/><strong>afd-os</strong></div>
      <time dateTime={today}>{now.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}</time>
      <button aria-label="Settings" onClick={onOpenSettings}><Settings size={21}/></button>
      <button aria-label="Quick add" onClick={()=>setSheet('add')}><Plus size={18}/></button>
    </header>
    <Arc turn={turn} step={step} {...slides[index]}/>
    <aside className="home-context" aria-label={covers[index].title+' details'}>
      <div key={index} className="home-reveal"><Panel {...props} flow={flow}/></div>
    </aside>
  </div>
}
