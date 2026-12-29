import { useEffect, useRef, useState } from 'react'
import { formatUsd } from '../currency'
import { parseAmount } from '../cashForecast'
import { dateKey, isDateKey } from '../dates'
import { accountNames, brokerCash, changeNames, flowNames, investmentSummary, postActivity } from '../financeLedger'
import { normalizeTicker, validateTradingStock } from '../tradingHoldings'
import { Action, Field, Line, Modal } from './MoneyUi'

const usd = v=>v==null?'—':formatUsd(v, Number.isInteger(v)?0:2)
const validShares = value => /^\d+([.,]\d{1,10})?$/.test(String(value)) && Number(String(value).replace(',','.')) <= 1e12

export function ActivityForm({ finance, holding, initial, defaultAccount, quotes, meta, close, commit, busyError }) {
  const [kind,setKind] = useState(initial)
  const [account,setAccount] = useState(holding?.account || defaultAccount || 'trading')
  const [cash,setCash] = useState('')
  const [ticker,setTicker] = useState('')
  const [shares,setShares] = useState(holding?.units ?? '')
  const [basis,setBasis] = useState('')
  const [review,setReview] = useState(null)
  const [error,setError] = useState('')
  const [pending,setPending] = useState(false)
  const lookup = useRef(null)
  useEffect(()=>()=>lookup.current?.abort(),[])
  const quantity = validShares(shares) ? Number(String(shares).replace(',','.')) : null
  const needsAmount = !['add','remove','correction','split'].includes(kind)
  const amount = parseAmount(cash)
  const showBasis = holding && ['correction','sell','transferIn','transferOut'].includes(kind)
  const names = holding ? changeNames : flowNames
  const title = kind==='add'?'Add stock':kind==='remove'?'Remove stock':names[kind]
  const external = ['deposit','withdrawal'].includes(kind)
  const submit = async e=>{
    e.preventDefault()
    if(pending) return
    setError('')
    try {
      const event = { id:crypto.randomUUID(),date:dateKey(),stamp:new Date().toISOString(),account,kind }
      if (needsAmount) {
        if (!(amount>0)) throw new Error('Enter a positive amount in USD.')
        event.amount=amount
      }
      if (holding) {
        event.previous=holding.units
        event.units=quantity
        event.ticker=holding.ticker
        if (showBasis && basis!=='') {
          if (!(parseAmount(basis)>0)) throw new Error('Check the cost basis or leave it blank.')
          event.basis=parseAmount(basis)
        }
      }
      if (kind==='add') {
        event.ticker = normalizeTicker(ticker)
        event.units = quantity
        validateTradingStock(finance,event.ticker,event.units)
        const controller=new AbortController()
        lookup.current=controller
        setPending(true)
        event.quote=await meta.lookupQuote(event.ticker,{signal:controller.signal})
        if (controller.signal.aborted) return
      }
      const next=postActivity(finance,event)
      setReview({event,next,summary:investmentSummary(next,quotes,meta.status)})
    } catch (err) {
      if(!lookup.current?.signal.aborted) setError(err.message)
    } finally {setPending(false)}
  }
  return <Modal title={review ? 'Confirm '+title.toLowerCase():title} close={close}>
    {review ? <>
      <Line title="Account" value={accountNames[account]} detail={review.event.date}/>
      {kind==='transfer' && <Line title="Destination" value={accountNames[account==='trading'?'sarwa':'trading']}/>}
      {review.event.ticker && <Line title={review.event.ticker} value={kind==='remove'?'Remove':shares+' shares'} detail={holding && 'Previously '+holding.units}/>}
      {needsAmount && <Line title="Amount" value={usd(amount)}/>}
      {showBasis && <Line title="New total basis" value={basis ? usd(parseAmount(basis)) : 'Unknown'}/>}
      <Line title="New broker cash" value={usd(brokerCash(review.next,account))}/>
      <Line title="New portfolio value" value={usd(review.summary.total)}/>
      <p className="money-note">{external ? 'Investment gain stays the same. ' : review.next.activity.at(-1).reset ? 'A new performance baseline will start. ' : ''}Records a past event only. No cash moves or orders are sent.</p>
      {busyError && <p className="negative" role="alert">{busyError}</p>}
      <Action onClick={()=>commit(review.next, title+' recorded')}>Confirm entry</Action>
      <Action soft onClick={()=>setReview(null)}>Edit</Action>
    </> : <form onSubmit={submit}>
      <p>{dateKey()} · USD</p>
      {kind==='add' ? <Field label="Stock ticker" value={ticker} onChange={setTicker} autoCapitalize="characters" autoCorrect="off" required disabled={pending}/>
        : kind==='remove' ? <p className="money-note">Remove {holding.ticker} from your dashboard? This does not sell shares.</p>
        : <>
          {!holding && <Field label="Account" options={accountNames} value={account} onChange={setAccount}/>}
          <Field label={holding?'Reason':'Activity'} options={names} value={kind} onChange={value=>{setKind(value);setError('')}}/>
        </>}
      {(holding || kind==='add') && kind!=='remove' && <>
        {holding && <Line title={holding.ticker} value={holding.units+' shares'}/>}
        <Field label={holding?'New quantity':'Number of shares'} value={shares} onChange={setShares} inputMode="decimal" disabled={pending}/>
      </>}
      {needsAmount && <Field label={holding?'Transaction total · USD':kind==='deposit'?'External deposit · USD':'Amount · USD'} value={cash} onChange={setCash} inputMode="decimal"/>}
      {showBasis && <Field label="Updated total cost basis · USD (optional)" value={basis} onChange={setBasis} inputMode="decimal"/>}
      {showBasis && holding.cost>0 && !basis && <p className="money-note">Leaving this blank clears the previous basis of {usd(holding.cost)}. Enter the updated total to keep tracking gains.</p>}
      {external && <p className="money-note">Only record money entering or leaving the tracked accounts from outside. A transfer between brokers has its own activity type.</p>}
      {kind==='payout' && <p>Use for dividends received outside the portfolio. Broker cash stays unchanged.</p>}
      {kind==='transfer' && <p>Transfer from {accountNames[account]} to {accountNames[account==='trading'?'sarwa':'trading']}. Total investments stay unchanged.</p>}
      {['buy','sell'].includes(kind) && <p>Settles against recorded broker cash of {usd(brokerCash(finance,account))}.</p>}
      {kind==='split' && <p>Use split-adjusted quotes only. The total basis stays unchanged.</p>}
      {error && <p className="negative" role="alert">{error}</p>}
      <Action submit disabled={pending}>{pending?'Checking quote…':'Review '+title.toLowerCase()}</Action>
      <Action soft onClick={close}>Cancel</Action>
    </form>}
  </Modal>
}

export function ValuationForm({ finance, debt, initial, close, commit, busyError }) {
  const [name,setName] = useState(initial?.name || '')
  const [location,setLocation] = useState(initial?.location || '')
  const [purchase,setPurchase] = useState(initial?.purchaseValue ?? '')
  const [date,setDate] = useState(dateKey)
  const [value,setValue] = useState((debt ? initial?.principal : initial?.currentValue) ?? '')
  const [removing,setRemoving] = useState(false)
  const key = debt?'debts':'properties'
  const label = debt?'debt':'property'
  const parsed = parseAmount(value)
  const valid = name.trim() && parsed!=null && isDateKey(date) && date<=dateKey() && (!initial?.date || date>=initial.date) &&
    (debt || purchase==='' || parseAmount(purchase)!=null)
  const save = e => {
    e.preventDefault()
    if(!valid && !removing) return
    const id = initial?.id ?? crypto.randomUUID()
    const record = { ...initial,id,name:name.trim(),date,...(debt?{principal:parsed}:{location:location.trim(),purchaseValue:parseAmount(purchase),currentValue:parsed}) }
    const rows=finance[key] || []
    const updates=removing?rows.filter(v=>v.id!==id):initial?rows.map(v=>v.id===id?record:v):[...rows,record]
    const valuations = [...(finance.valuations || [])]
    const history = {id:crypto.randomUUID(),assetId:id,kind:label,name:record.name,date,value:removing?0:parsed}
    if(initial && !valuations.some(row=>row.assetId===id)) history.prior=initial
    commit({...finance,[key]:updates,valuations:[...valuations,history],scopeConfirmed:false},'Valuation updated')
  }
  return <Modal title={(initial?'Edit ':'Add ')+label} close={close}>
    <form onSubmit={save}>
      {removing ? <p>Remove {initial.name} from tracked balances? Earlier valuations stay in history.</p> : <>
        <Field label={debt?'Debt name':'Property name'} value={name} onChange={setName} maxLength={80} required/>
        {!debt && <>
          <Field label="Location (optional)" value={location} onChange={setLocation}/>
          <Field label="Purchase value (USD, optional)" value={purchase} onChange={setPurchase} inputMode="decimal"/>
        </>}
        <Field label={debt?'Principal remaining (USD)':'Current value (USD)'} value={value} onChange={setValue} inputMode="decimal"/>
        <Field type="date" label="Valuation date" value={date} onChange={setDate} max={dateKey()} min={initial?.date}/>
        {initial && <Line title="Previous value" value={usd(debt?initial.principal:initial.currentValue)} detail={initial.date || 'Undated'}/>}
      </>}
      {busyError && <p className="negative" role="alert">{busyError}</p>}
      <Action submit disabled={!removing&&!valid}>{removing?'Confirm removal':'Save '+label}</Action>
      {initial && <Action soft onClick={()=>setRemoving(!removing)}>{removing?'Keep record':'Remove '+label}</Action>}
    </form>
  </Modal>
}
