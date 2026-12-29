import usePhone from '../mobile/usePhone'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, CalendarDays, CalendarClock, ChartSpline, CircleCheck, Clock, Layers, ShieldCheck, SlidersHorizontal, Wallet } from 'lucide-react'
import { useClock, usePersistentState } from '../hooks'
import { useHomeGoals } from '../useHomeGoals'
import { useMoneyPrivacy } from '../mobile/Preferences'
import { useOs } from '../os'
import { dateKey, isDateKey } from '../dates'
import { addMonths, DEFAULT_CASH_PULSE, monthKey, monthLabel, setCommitmentActive, setPaymentCoverage } from '../cashPulse'
import { cashMonth, cents, dailyForecast, entryKey, parseAmount, purchaseScenario, reconcileBalance, reviseTerms, settleCash, undoSettlement } from '../cashForecast'
import { formatUsd } from '../currency'
import { Action, Field, Line, Modal, MoneyPlot, Options, Top } from '../expenses/MoneyUi'

const usd = value => value == null ? '—' : formatUsd(value, Number.isInteger(value) ? 0 : 2)
const pretty = day => new Date(day+'T12:00:00').toLocaleDateString('en-US', {month:'short',day:'numeric',year:'numeric'})
const categories = ['Housing','Food','Transport','Family','Health','Utilities','Travel','Other']
const keyOf = item => item.type === 'income' ? 'income' : item.type === 'recurring' ? 'commitments' : 'oneOffs'
const isObject = x => !!x && typeof x === 'object'

function EventForm({ initial, save, close, now }) {
  const today = dateKey(now)
  const [type,setType] = useState(initial?.type || 'one-off')
  const [name,setName] = useState(initial?.name || '')
  const [amount,setAmount] = useState(initial?.amount || '')
  const [category,setCategory] = useState(initial?.category || 'Other')
  const [due,setDue] = useState(initial?.dueDate || today)
  const [day,setDay] = useState(initial?.dueDay || now.getDate())
  const earliest = initial?.amount ? monthKey(addMonths(now,1)) : monthKey(now)
  const [effective,setEffective] = useState([earliest,initial?.versions?.at(-1)?.until,initial?.startMonth].filter(Boolean).sort().at(-1))
  const [end,setEnd] = useState(initial?.endMonth || '')
  const [repeat,setRepeat] = useState(initial?.repeat || false)
  const [active,setActive] = useState(initial?.active !== false)
  const recurrent = type === 'recurring'
  const income = type === 'income'
  const valid = name.trim() && parseAmount(amount)>0 &&
    (recurrent ? Number.isInteger(+day) && day>=1 && day<=31 && isDateKey(effective+'-01') &&
      effective >= earliest && (!end || (isDateKey(end+'-01') && end>=effective)) : isDateKey(due))
  const submit = e => {
    e.preventDefault()
    if (!valid) return
    const prior = { ...initial }
    delete prior.type
    const item = { ...prior, id: prior.id || crypto.randomUUID(), name: name.trim(), amount: parseAmount(amount), category }
    if (recurrent) {
      const rule = prior.amount ? reviseTerms(prior, { ...item, dueDay:+day }, effective)
        : { ...item, dueDay:+day, startMonth:effective }
      save(type, { ...setCommitmentActive(rule, active, now), endMonth:end || null })
    } else save(type, { ...item, dueDate:due, ...(income && { repeat }) })
  }
  return <Modal title={initial ? 'Edit schedule' : 'New cash event'} close={close}>
    <form onSubmit={submit}>
      {!initial && <Options choices={{'one-off':'Payment',recurring:'Monthly',income:'Income'}} active={type} change={setType} label="Cash event"/>}
      <Field label="Name" value={name} onChange={setName} required maxLength={80}/>
      <Field label="Amount (USD)" value={amount} onChange={setAmount} inputMode="decimal" required/>
      {!income && <Field label="Category" value={category} onChange={setCategory} options={Object.fromEntries(categories.map(c=>[c,c]))}/>}
      {recurrent ? <>
        <Field label="Due day" value={day} type="number" min={1} max={31} onChange={setDay}/>
        <Field label="Effective from" type="month" min={earliest} value={effective} onChange={setEffective}/>
        <Field label="Last payment month (optional)" type="month" min={effective} value={end} onChange={setEnd}/>
        <label className="money-check"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active commitment</label>
        <p>Earlier obligations keep their terms. Pausing an existing rule stops new payments from next month.</p>
      </> : <Field label={income ? 'Next payment' : 'Due date'} type="date" value={due} onChange={setDue} required/>}
      {income && <>
        <label className="money-check"><input type="checkbox" checked={repeat} onChange={e=>setRepeat(e.target.checked)}/>Repeat monthly</label>
        <p>Expected income is excluded until received. Confirm each deposit in the schedule.</p>
      </>}
      <Action submit disabled={!valid}>{initial ? 'Save changes' : 'Add to plan'}</Action>
    </form>
  </Modal>
}

function Purchase({ plan, amount, setAmount, open, timing, sidebar }) {
  const [credit, setCredit] = useState('0')
  const [arrival, setArrival] = useState(plan.end)
  const spend = parseAmount(amount)
  const extra = timing ? parseAmount(credit) : 0
  const outcome = purchaseScenario(plan, spend, extra, arrival)
  const bad = outcome?.margin < 0
  if (plan.margin == null) return <Action soft onClick={()=>open(plan.stale ? 'balance' : 'buffer')}>{plan.stale ? 'Check balance' : 'Set a buffer'}</Action>
  return <>
    <p>Buy today · No changes saved</p>
    <div className={sidebar ? 'money-surface' : ''}>
      <Field label="Purchase · USD" inputMode="decimal" value={amount} onChange={setAmount}/>
      <input aria-label="Purchase amount" type="range" min="0" max={Math.max(7000,Math.ceil(plan.balance/1000)*1000)} step="50" value={spend ?? 0} onChange={e=>setAmount(e.target.value)} onTouchStart={e=>e.stopPropagation()}/>
      {!sidebar && <div className="money-pair">{[2000,4000].map(v=><Action soft key={v} onClick={()=>setAmount(v)}>{usd(v)}</Action>)}</div>}
      {timing && <>
        <Field label="Hypothetical income · USD" value={credit} onChange={setCredit} inputMode="decimal"/>
        <Field label="Arrival date" type="date" value={arrival} onChange={setArrival} min={plan.start} max={plan.end}/>
      </>}
      {!outcome || extra==null || (timing && (!isDateKey(arrival) || arrival<plan.start || arrival>plan.end)) ? <p className="negative">Enter valid amounts and dates within this period.</p> : <>
        <strong className="money-total">{timing ? outcome.feasible ? pretty(outcome.feasible) : 'No date in this window' : usd(Math.abs(outcome.margin))}</strong>
        <p>{timing ? 'First purchase date keeping the remaining days above your buffer' : bad ? 'Below your buffer from '+pretty(outcome.breach) : 'Left above your buffer'}</p>
        <MoneyPlot points={outcome.days} floor={plan.buffer} step label="Purchase today"/>
        {!timing && <Line icon={Clock} title="When would it fit?" onClick={()=>open('timing')}/>}
        <p className={'money-note'+(bad?' negative':'')}>{bad ? 'Buying today would leave a '+usd(-outcome.margin)+' shortfall.' : 'The purchase fits the listed outflows.'} {timing ? 'The chart assumes a purchase today. Waiting alone cannot repair a shortfall without an inflow.' : 'Unrecorded spending can change this result.'}</p>
      </>}
    </div>
    <Line icon={Layers} title="Forecast inputs" onClick={()=>open('inputs')}/>
    {!sidebar && <Action soft onClick={()=>{setAmount(2000);open('cash')}}>Discard scenario</Action>}
  </>
}

const names = {cash:'Cash',schedule:'Payment schedule',inputs:'Forecast inputs',purchase:'Test a purchase',timing:'When would it fit?',spending:'Monthly spending'}
export default function Cash({active=true}) {
  const phone = usePhone()
  const [cash,saveCash] = usePersistentState('afd-cash-pulse',DEFAULT_CASH_PULSE,isObject)
  const [hidden,hide] = useMoneyPrivacy()
  const [home,setHome] = useHomeGoals()
  const {announce} = useOs()
  const tick = useClock()
  const [writtenAt,setWrittenAt] = useState(tick)
  const now = writtenAt>tick ? writtenAt : tick
  const plan = useMemo(()=>dailyForecast(cash,home.goals.cashBuffer,now),[cash,home.goals.cashBuffer,now])
  const {state, balance, margin, stale, low, pending, buffer, due, scheduled, settled, income, allowance} = plan
  const [view,change] = useState('cash')
  const [dialog,setDialog] = useState(null)
  const [amount,setAmount] = useState(2000)
  const [draft,setDraft] = useState('')
  const [month,setMonth] = useState(monthKey(now))
  const [error,setError] = useState('')
  const ref = useRef(null)
  const close = () => { setDialog(null);setError('') }
  const open = key => {
    close()
    if (names[key]) {
      change(key)
      ref.current?.closest('.screen-scroll')?.scrollTo({top:0})
    } else {
      setDraft(({balance,buffer,allowance})[key] ?? '')
      setDialog({key,base:cash})
    }
  }
  const edit = (key,item) => setDialog({key,item,base:cash})
  useEffect(()=>{
    function route(e) {
      const {view:next='entry',amount:value} = e.detail || {}
      ref.current?.closest('.screen-scroll')?.scrollTo({top:0})
      if (value != null) setAmount(value)
      if (names[next]) { change(next); setDialog(null) }
      else if (next === 'next') {
        change('schedule')
        if (plan.next && !hidden) setDialog({key:'payment',item:plan.next,base:cash})
      } else if (!hidden) {
        setDraft(next==='balance' ? plan.balance ?? '' : '')
        setDialog({key:next,base:cash})
      }
    }
    window.addEventListener('afd-cash',route)
    window.addEventListener('afd-add-payment',route)
    return ()=>{window.removeEventListener('afd-cash',route);window.removeEventListener('afd-add-payment',route)}
  },[plan,cash,hidden])
  const commit = (next,message) => {
    if ((dialog?.base && cash !== dialog.base) || !next || next===cash) {
      setError('The record changed. Close and review it again.')
      return
    }
    setWrittenAt(new Date())
    const success = saveCash(next)
    close()
    if(success) announce(message,'var(--acc-cash)',{
      label:'Undo',onClick:()=>saveCash(current=>current===next ? cash : current),
    })
  }
  const event = dialog?.item
  const occurrence = event && settled.get(entryKey(event))
  const saveRule = (type,item) => {
    const key = keyOf({type})
    const rows = state[key] || []
    commit({...state,[key]:event ? rows.map(row=>row.id===item.id ? item : row) : [...rows,item]},'Schedule saved')
  }
  const row = item => {
    const record = settled.get(entryKey(item))
    const received = item.type==='income'
    const status = record?.kind==='cancelled' ? 'Cancelled' : item.covered ? 'Settled' : received ? 'Expected' : item.dueDate<plan.start ? 'Overdue' : 'Reserved'
    return <Line key={entryKey(item)} icon={item.covered?CircleCheck:received?Banknote:CalendarDays} title={item.name}
      detail={pretty(item.dueDate)+' · '+status} value={usd(item.amount)} onClick={()=>edit('payment',item)}/>
  }
  const overview = <>
    <Line icon={Wallet} title="Balance" value={usd(balance)} detail={balance!=null ? pretty(dateKey(new Date(state.cashAsOf))) : 'Not recorded'} onClick={()=>open('balance')}/>
    <Line icon={CalendarDays} title="Planned outflows" value={usd(-due)} onClick={()=>open('schedule')}/>
    {(view==='inputs'||allowance>0) && <Line icon={Banknote} title="Daily allowance" detail={allowance ? usd(allowance)+' per day × 90' : 'Unbudgeted'} value={allowance ? usd(-allowance*90) : 'Set'} onClick={()=>open('allowance')}/>}
    <Line icon={ShieldCheck} title="Buffer" value={buffer == null?'Set':usd(-buffer)} onClick={()=>open('buffer')}/>
  </>
  const purchase = <Purchase {...{plan,amount,setAmount,open}} timing={view==='timing'} sidebar={view==='cash'}/>
  const report = cashMonth(state.journal || [],month)
  const scenario = ['timing','purchase'].includes(view)
  const adjust = kind => commit(settleCash(state,event,kind,crypto.randomUUID()),'Planner updated')
  const modal = active ? dialog?.key : null
  const parsed = parseAmount(draft)
  const gap = parsed!=null && balance!=null ? cents(parsed-balance) : null
  const dismiss = () => hide(!hidden)
  const top = <Top title={phone && view==='cash' && !stale && !hidden ? 'Cash balance' : names[view]} hidden={hidden} toggle={dismiss} back={view==='cash' ? null : ()=>open(view==='timing'?'purchase':'cash')} add={['cash','schedule'].includes(view)?()=>open('entry'):null} addLabel="New payment"/>
  if(hidden) return <div className="money-page" ref={ref}>{top}<strong className="money-total">••••</strong><p>Reveal balances to review cash.</p></div>
  return <div className="money-page" ref={ref}><section>
    {top}
    {view==='cash' && <>
      {stale ? <>
        <strong className="money-total">{balance==null?'Add a balance':'Update needed'}</strong>
        <p>Check your balance to calculate your margin.</p>
        <Action onClick={()=>open('balance')}>{balance==null?'Set balance':'Check balance'}</Action>
      </> : <>
        {phone && <strong className="money-total cash-balance">{usd(balance)}</strong>}
        <p>{phone && <b>{usd(margin==null?low.value:Math.abs(margin))} · </b>}{margin==null?'After listed outflows':margin<0?'Below your buffer':'Above your buffer'}</p>
        {!phone && <strong className="money-total">{usd(margin==null?low.value:Math.abs(margin))}</strong>}
        <p>Lowest projected balance · {usd(low.value)}{plan.firstBreach && ' · Breach '+pretty(plan.firstBreach)}</p>
        <MoneyPlot points={plan.days} floor={buffer} step label="Cash forecast"/>
      </>}
      <div className="cash-sections">
        <div>
      <h2>Next 90 days<button onClick={()=>open('inputs')}>Details</button></h2>
      {overview}
      <Action soft onClick={()=>open('purchase')}><SlidersHorizontal size={18}/> Test a purchase</Action>
        </div>
        <div>
      <h2>Coming up<button onClick={()=>open('schedule')}>All payments</button></h2>
      {pending.slice(0,5).map(row)}
      {!pending.length && <p>No unpaid commitments in this window.</p>}
        </div>
      </div>
      <Line icon={ChartSpline} title="Monthly spending" onClick={()=>open('spending')}/>
    </>}
    {scenario && purchase}
    {view==='inputs' && <>
      <p>{pretty(plan.start)} – {pretty(plan.end)} · 90 days ahead</p>
      {overview}
      <Line icon={Banknote} title="Expected income" value="Excluded" onClick={()=>open('schedule')}/>
      <p className="money-note">The lowest balance includes arrears once, dated payments and 90 daily allowances. {allowance?'':'Daily spending is unbudgeted. '}Confirm income after receipt. {state.scope!=='outside'&&'Check the balance excludes brokerage cash.'}</p>
    </>}
    {view==='schedule' && <>
      <p>Next 90 days and arrears · Tap to review</p>
      {scheduled.map(row)}
      {!scheduled.length && <p>No payments scheduled.</p>}
      <h2>Expected income</h2>
      {income.map(row)}
      {!income.length && <p>Income enters cash when you confirm receipt.</p>}
      <h2>Monthly commitments</h2>
      {state.commitments.map(item=><Line key={item.id} icon={CalendarClock} title={item.name} detail={item.active ? 'Due day '+item.dueDay : 'Paused'} value={item.amount?usd(item.amount):'Set'} onClick={()=>edit('entry',{...item,type:'recurring'})}/>)}
      <h2>Other dates</h2>
      {state.oneOffs.filter(item=>item.dueDate>plan.end || (item.dueDate<plan.start && item.coveredAt)).map(item=>item.dueDate>plan.end ?
        <Line key={item.id} title={item.name} detail={item.dueDate} value={usd(item.amount)} onClick={()=>edit('entry',{...item,type:'one-off'})}/> :
        row({...item,type:'one-off',month:item.dueDate.slice(0,7),covered:true}))}
      {(state.income||[]).filter(r=>r.repeat || r.dueDate>plan.end).map(r=><Line key={r.id} title={r.name} value={usd(r.amount)} detail={r.repeat?'Monthly income':'Expected '+r.dueDate} onClick={()=>edit('entry',{...r,type:'income'})}/>)}
      <Action onClick={()=>open('entry')}>New cash event</Action>
    </>}
    {view==='spending' && <>
      <Field type="month" label="Month" value={month} max={monthKey(now)} onChange={v=>{if(isDateKey(v+'-01'))setMonth(v)}}/>
      <strong className="money-total">{usd(report.expenses)}</strong>
      <p>Recorded debits · {monthLabel(month)}</p>
      {report.categories.map(([name,value])=><Line key={name} title={name} value={usd(value)}/>)}
      <Line title="Recorded income" value={usd(report.income)}/>
      <Line title="Savings rate" value={report.rate==null?'—':report.rate.toFixed(1)+'%'}/>
      {report.canReview && !report.reviewed && month < monthKey(now) && <Action soft onClick={()=>open('review')}>Reconcile month</Action>}
      {report.rate==null && <p className="money-note">Requires a reconciled month with positive income. Included payments and unclassified gaps are excluded.</p>}
      <h2>Journal</h2>
      {report.entries.slice().reverse().map(item=><Line key={item.id} title={item.item?.name || (item.kind==='review'?'Month reviewed':'Balance update')} detail={item.date+' · '+(item.gap ? usd(item.gap)+' unclassified' : item.kind)} value={usd(item.balance ?? item.delta)}/>)}
    </>}
  </section>
  {view==='cash' && <aside><h2>Test a purchase</h2>{purchase}</aside>}
  {scenario && <aside><h2>Your current plan</h2><div className="money-surface">{overview}{pending.slice(0,4).map(row)}</div></aside>}
  {error && <p role="alert">{error}</p>}
  {modal==='review' && <Modal title="Reconcile month" close={close}>
    <p>Confirm every expense and net income entry from {monthLabel(month)} is recorded, excluding transfers.</p>
    <Line title="Income" value={usd(report.income)}/>
    <Line title="Expenses" value={usd(report.expenses)}/>
    <Action onClick={()=>commit({...state,journal:[...state.journal,{id:crypto.randomUUID(),date:month+'-01',stamp:new Date().toISOString(),kind:'review'}]},'Month reviewed')}>Confirm all entries</Action>
  </Modal>}
  {modal==='entry' && <EventForm initial={event} save={saveRule} close={close} now={now}/>}
  {modal==='payment' && <Modal title={event.name} close={close}>
    <p>{pretty(event.dueDate)} · {event.type}</p><strong className="money-total">{usd(event.amount)}</strong>
    {event.covered ? <>
      <p className="money-note">{occurrence?.kind==='cancelled'?'Cancelled':occurrence?.kind==='paid'?'Paid after balance update':'Already covered'}</p>
      {(!occurrence || occurrence.snapshot===state.cashAsOf) && <Action onClick={()=>commit(occurrence ? undoSettlement(state,occurrence.id) : setPaymentCoverage(state,event,false),'Reopened')}>Reopen and reverse</Action>}
    </> : <>
      <p className="money-note">Choose how this relates to your saved balance. No bank transaction will be sent.</p>
      <Action disabled={balance==null || (event.type!=='income' && balance<event.amount)} onClick={()=>adjust('paid')}>{event.type==='income'?'Received':'Paid'} after balance update</Action>
      <Action soft disabled={balance==null} onClick={()=>adjust('included')}>Already in saved balance</Action>
      {balance==null && <Action soft onClick={()=>open('balance')}>Set balance first</Action>}
      <Action soft onClick={close}>{event.type==='income'?'Keep pending':'Keep reserved'}</Action>
      {event.type==='one-off' && <Action soft onClick={()=>edit('entry',state.oneOffs.find(i=>i.id===event.id))}>Edit payment</Action>}
      <Action soft onClick={()=>adjust('cancelled')}>Cancel this occurrence</Action>
    </>}
  </Modal>}
  {['balance','gap','buffer','allowance'].includes(modal) && <Modal title={{balance:'Update balance',gap:'What changed?',buffer:'Protected buffer',allowance:'Daily allowance'}[modal]} close={close}>
    {modal==='gap' ? <>
      <Line title="Expected" value={usd(balance)}/><Line title="Entered" value={usd(parsed)}/>
      {gap!=null && <><strong className="money-total">{usd(gap)}</strong><p>Unexplained difference</p></>}
      <p className="money-note">Cash outside brokerage. This check starts a new snapshot today. Earlier entries stay in the journal.</p>
      <Action onClick={()=>commit(reconcileBalance(state,draft,crypto.randomUUID()),'Balance updated')}>{parsed===0?'Confirm zero balance':gap?'Keep difference unclassified':'Confirm balance'}</Action>
      <Action soft onClick={()=>setDialog({...dialog,key:'balance'})}>Edit amount</Action>
    </> : <>
      <Field label={{balance:'Cash outside brokerage · USD',buffer:'Minimum cash · USD',allowance:'Everyday spending per day · USD'}[modal]} value={draft} onChange={setDraft} inputMode="decimal"/>
      {modal==='balance' && <Line title="Expected" value={usd(balance)}/>}
      <Action disabled={parsed==null || (modal==='buffer' && (!Number.isInteger(parsed)||parsed<1||parsed>10000000))}
        onClick={()=>{
          if(modal==='balance') setDialog({...dialog,key:'gap'})
          else if(modal==='allowance') commit({...state,allowance:parsed},'Allowance updated')
          else {setHome(prev=>({...prev,goals:{...prev.goals,cashBuffer:parsed}}));close()}
        }}>{modal==='balance'?'Compare balances':'Update '+modal}</Action>
    </>}
  </Modal>}
  </div>
}
