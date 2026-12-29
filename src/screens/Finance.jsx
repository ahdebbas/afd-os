import usePhone from '../mobile/usePhone'
import { capturePlot, reshapePlot } from '../expenses/PortfolioMotion'
import { validQuote } from '../quoteCache'
import StockMark from '../StockMark'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, Layers, Sprout, TrendingUp, RefreshCw, History, Landmark, Plus, ChartPie, Target } from 'lucide-react'
import { FINANCE, holdingSymbol, reconcileFinance } from '../data'
import { useQuotes, useQuotesMeta } from '../quotes'
import { useClock, usePersistentState } from '../hooks'
import { useMoneyPrivacy } from '../mobile/Preferences'
import { useOs } from '../os'
import { DEFAULT_CASH_PULSE } from '../cashPulse'
import { parseAmount } from '../cashForecast'
import { formatUsd } from '../currency'
import { acceptSplit, accountNames, balanceSheet, brokerCash, changeNames, flowNames, futureValue, holdingGroups, investmentPeriod, investmentSummary, valuation } from '../financeLedger'
import { ActivityForm, ValuationForm } from '../expenses/FinanceForms'
import { Action, Field, Line, MoneyPlot, Options, Top } from '../expenses/MoneyUi'

const usd = v=>Number.isFinite(v)?formatUsd(v,Number.isInteger(v)?0:2):'—'
const signed = n=>n>0?'+'+usd(n):usd(n)
const stamp = s=>s?new Date(s).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'Unknown'
const titles = {invest:'Finance',worth:'Finance',activity:'Activity',prices:'Price sources',project:'Projection',...accountNames}
const kinds = {...changeNames,...flowNames,add:'Stock added',remove:'Stock removed'}
const keyOf = p=>p.account+'/'+p.ticker
const empty=[]
const isObject = v=>!!v && typeof v==='object'

const dollars = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
const portfolioDollars = value => Number.isInteger(value) ? '$' + value.toLocaleString('en-US') : amount(value)
const unitPrice = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4})
const amount = value => Number.isFinite(value) ? dollars.format(value) : '—'

function DailyMove({quote}) {
  const pct = quote?.changePct
  if (!Number.isFinite(pct)) return null
  return <span className={pct>0?'positive':pct<0?'negative':''}>
    Day {pct>0?'+':''}{pct.toFixed(2)}%
  </span>
}

function HoldingRow({position:p, fund, onSelect}) {
  const price = p.quote?.price ?? (p.units>0 && p.value>0 ? p.value/p.units : null)
  const status = p.pendingSplit ? 'Review split' : p.missing ? 'Price needed' :
    p.current ? null : p.quote ? 'Cached' : 'Recorded'
  return <button className="holding-row" data-ticker={p.ticker} data-position={keyOf(p)} onClick={()=>onSelect(p)}>
    <StockMark ticker={p.ticker} size={32}/>
    <b>{p.ticker}</b>
    <strong>{amount(p.value)}</strong>
    <small>{p.units==null ? 'Units unknown' : price && !p.pendingSplit ?
      <>{p.units} × {unitPrice.format(price)}</> : p.units+(fund?' units':' shares')}</small>
    <small>{status || <DailyMove quote={p.quote}/>}</small>
  </button>
}

function MarketView({summary, cash, benchmark, meta, onSelect, period, range, setRange}) {
  const phone = usePhone()
  const groups = holdingGroups(summary.positions)
  const breakdown = groups.map(group => ({ name:group.name, value:group.total }))
  if (cash > 0) breakdown.push({ name:'Broker cash', value:cash })
  const loading = meta.status==='loading'
  const comparison = validQuote(benchmark) && !groups.some(g=>g.rows.some(p=>p.ticker==='QQQ'))
  return <section className="market-view" aria-label="Market overview">
    <div className="portfolio-overview">
      <div className="portfolio-head">
        <div>
          {!phone && <small>Portfolio value</small>}
          <strong className="money-total">{portfolioDollars(summary.total)}</strong>
        </div>
        <button onClick={()=>meta.refresh()} disabled={loading} aria-label="Refresh market prices">
          <RefreshCw size={17}/>
        </button>
      </div>
      {period.gain != null ?
        <p className="portfolio-change">
          <b className={period.gain >= 0 ? 'positive' : 'negative'}>
            {period.gain > 0 ? '↗ ' : period.gain < 0 ? '↘ ' : ''}{portfolioDollars(Math.abs(period.gain))} {period.gain < 0 ? 'loss' : 'gain'}
          </b>
          {period.flows !== 0 && <span> · {portfolioDollars(Math.abs(period.flows))} {period.flows < 0 ? 'withdrawn' : 'added'}</span>}
        </p> :
        <p>{period.reason || 'Waiting for a second daily value'}</p>}
      {period.points.length >= 2 && <MoneyPlot compact={phone} key={range} points={period.points} label="Portfolio value · USD"/>}
      <Options choices={{7:'7D',30:'30D',90:'90D',365:'1Y'}} active={range} change={setRange} subtle label="Investment period"/>
    </div>
    {phone && <>
      <h2>Holdings</h2>
      {groups.flatMap(group=>group.rows.map(p=><HoldingRow key={keyOf(p)} position={p} fund={group.name==='ETFs'} onSelect={onSelect}/>))}
      {cash>0 && <Line icon={Landmark} title="Broker cash" value={amount(cash)}/>}
    </>}
    {summary.total > 0 && breakdown.length > 1 && <>
      <h2>Breakdown</h2>
      <div className="portfolio-split" aria-hidden="true">
        {breakdown.map(part => <i key={part.name} style={{flex:part.value}}/>)}
      </div>
      <div className="portfolio-legend">
        {breakdown.map(part => <span key={part.name}>{part.name} {Math.round(part.value / summary.total * 100)}%{phone && " · "+amount(part.value)}</span>)}
      </div>
    </>}
    {!phone && <>
    {groups.map(({name,rows,total})=><section key={name} aria-label={name} className="holding-group">
      <h2>{name}<span>{amount(total)}</span></h2>
      {rows.map(p=><HoldingRow key={keyOf(p)} position={p} fund={name==='ETFs'} onSelect={onSelect}/>)}
    </section>)}
    {cash>0 && <Line icon={Landmark} title="Broker cash" value={amount(cash)}/>}
    </>}
    {!!groups.length && <small className="market-time">
      Day change since previous close{meta.syncedAt && ' · Checked '+stamp(meta.syncedAt)}
    </small>}
    {comparison && !!groups.length && <div className="market-index">
      <b>QQQ benchmark</b><span>{unitPrice.format(benchmark.price)}</span>
      {meta.status==='live' ? <DailyMove quote={benchmark}/> : 'Cached'}
    </div>}
  </section>
}

function Projection({total, milestone, save}) {
  const [target,setTarget]=useState(milestone ?? '')
  const [monthly,setMonthly]=useState('0')
  const [rate,setRate]=useState('0')
  const annual = /^-?\d+(?:[.,]\d+)?$/.test(rate)?Number(rate.replace(',','.')):null
  const result=futureValue(total,parseAmount(monthly),annual)
  const goal=parseAmount(target)
  return <>
    <p>Investments in three years · illustrative USD</p>
    <strong className="money-total">{usd(result)}</strong>
    <p>Starting with {usd(total)}. Monthly compounding with deposits at month end. Excludes fees and taxes.</p>
    <Field label="Monthly contribution · USD" value={monthly} onChange={setMonthly} inputMode="decimal"/>
    <Field label="Annual change · % (−100 to 100)" value={rate} onChange={setRate}/>
    <Field label="Investment goal · USD" value={target} onChange={setTarget} inputMode="decimal"/>
    {goal>0 && result!=null && <Line title={result>=goal?'Above goal':'Still to go'} value={usd(Math.abs(goal-result))}/>}
    <Action disabled={!(goal>0)||goal===milestone} onClick={()=>save(goal)}>Save goal</Action>
    <p className="money-note">Only the goal is saved. These assumptions never change recorded balances.</p>
  </>
}

function Position({position:p,finance,quotes,meta,edit,save}) {
  const quote=quotes?.[holdingSymbol(p)]
  const adjusted=meta.status==='live' && acceptSplit(finance,p,quote)
  const known=p.cost>0 && p.value!=null
  const low=p.quote?.low52 ?? p.low52
  const high=p.quote?.high52 ?? p.high52
  const price=p.quote?.price ?? p.price
  const change=p.quote?.changePct
  return <>
    <div className="stock-heading">
      <StockMark ticker={p.ticker} size={44}/>
      <div><b>{p.name}</b><p>{p.broker || accountNames[p.account]}</p></div>
    </div>
    <strong className="money-total">{usd(p.value)}</strong>
    <Line title="Shares" value={p.units??'Unknown'}/>
    <Line title={p.current?'Latest price':p.quote?'Cached price':'Recorded price'} value={price>0 ? unitPrice.format(price) : '—'}
      detail={stamp(p.quote?.marketAt??p.priceDate)}/>
    {!p.pendingSplit && <>
      <Line title="Daily move" detail={p.current?'Since previous close':'Latest available quote'} value={Number.isFinite(change)?(change>0?'+':'')+change.toFixed(2)+'%':'—'}/>
      <Line title="52-week range" detail={p.quote?.low52==null?'Recorded values':'Market data'} value={low>0 && high>low ? usd(low)+' – '+usd(high) : 'Unavailable'}/>
      {low>0 && high>low && Number.isFinite(price) && <progress aria-label="Price in 52-week range" max={high-low} value={Math.max(0,Math.min(price-low,high-low))}/>}
    </>}
    <Line title="Cost basis" value={known?usd(p.cost):'Unknown'}/>
    <Line title="Unrealized gain" value={known?signed(Math.round((p.value-p.cost)*100)/100):'—'}/>
    {p.pendingSplit ? <>
      <p className="money-note">Valuation paused. Check the split-adjusted price against your broker before confirming.</p>
      {adjusted && <Action onClick={()=>save(adjusted,'Adjusted price accepted')}>Confirm {usd(quote.price)} · {stamp(quote.marketAt)}</Action>}
      <Action soft onClick={()=>meta.refresh()}>Refresh prices</Action>
    </> : p.units!=null ? <Action onClick={()=>edit('correction',p)}>Edit shares or basis</Action> : <p>Only the recorded value is available.</p>}
    {p.account==='trading' && <Action soft onClick={()=>edit('remove',p)}>Remove from Trading</Action>}
  </>
}

export default function Finance({active=true,goTo}) {
  const phone = usePhone()
  const [saved,save] = usePersistentState('afd-finance',FINANCE,isObject)
  const finance = useMemo(()=>reconcileFinance(saved),[saved])
  const [cash] = usePersistentState('afd-cash-pulse',DEFAULT_CASH_PULSE,isObject)
  const [history,setHistory] = usePersistentState('afd-finance-snapshots',empty,Array.isArray)
  const [hidden,hide] = useMoneyPrivacy()
  const {announce} = useOs()
  const quotes = useQuotes()
  const meta = useQuotesMeta()
  const tick = useClock()
  const now = useMemo(()=>{
    const fetched = Date.parse(meta.syncedAt)
    return fetched>+tick && fetched-Number(tick)<60000 ? new Date(fetched) : tick
  },[tick,meta.syncedAt])
  const summary = useMemo(()=>investmentSummary(finance,quotes,meta.status,now),[finance,quotes,meta.status,now])
  const current = useMemo(()=>valuation(finance,quotes,meta.status,now),[finance,quotes,meta.status,now])
  const {total,positions,accounts}=summary
  const {activity=empty}=finance
  const [range,setRange]=useState('30')
  const origin = useRef(null)
  const restoreScroll = useRef(0)
  const [view,setView]=useState('invest')
  const [form,setForm]=useState(null)
  const root=useRef(null)
  const oldPlot = useRef(null)
  function changeRange(next) {
    if (next === range) return
    oldPlot.current = capturePlot(root.current)
    setRange(next)
  }
  useLayoutEffect(() => {
    const previous = oldPlot.current
    oldPlot.current = null
    if (previous) return reshapePlot(root.current, previous)
  }, [range])
  const sheet=balanceSheet(finance,total,cash)
  const period=useMemo(()=>investmentPeriod(history,current,activity,+range),[history,current,activity,range])
  const position=positions.find(p=>keyOf(p)===view)
  const account=Object.hasOwn(accountNames,view)
  const main=['invest','worth'].includes(view)
  const edit=(kind,item)=>setForm({kind,item,base:saved})
  const open=(key,from=null)=>{
    const screen = root.current?.closest('.screen-scroll')
    origin.current = from ? {view:from, scroll:screen?.scrollTop ?? 0} : null
    restoreScroll.current = 0
    setForm(null)
    setView(key)
  }
  const back = () => {
    const previous = origin.current
    open(previous?.view || position?.account || 'invest')
    restoreScroll.current = previous?.scroll ?? 0
  }
  useLayoutEffect(() => {
    root.current?.closest('.screen-scroll')?.scrollTo({top:restoreScroll.current})
  },[view,hidden])
  const route=useEffectEvent(({detail})=>{
    if (detail?.view==='trade' && !hidden) edit('deposit')
    else if (Object.hasOwn(titles,detail?.view)) open(detail.view)
  })
  useEffect(()=>{
    const handler=e=>route(e)
    window.addEventListener('afd-finance',handler)
    return ()=>window.removeEventListener('afd-finance',handler)
  },[])
  useEffect(()=>{
    if (!active || !current.verified || meta.status!=='live' || (!total && !activity.length)) return
    const today=history.find(item=>item.date===current.date)
    if (today && ['positionsKey','ledgerId','marketTotal','verified'].every(key=>today[key]===current[key])) return
    setHistory(rows=>[...rows.filter(row=>row.date!==current.date),current])
  },[active,activity.length,history,current,meta.status,setHistory,total])

  const busyError=form && form.base!==saved ? 'Your portfolio changed. Close and reopen this form to review the latest values.' : ''
  const commit=(next,message)=>{
    if (busyError) return
    const stored=save(next)
    if (form?.kind==='remove') open('trading')
    if (next.scopeConfirmed && !finance.scopeConfirmed) open('worth')
    setForm(null)
    announce(stored?message:'Kept in memory. Retry saving before closing.')
  }
  const props={finance,close:()=>setForm(null),busyError,commit}
  const top=<Top title={hidden?'Finance':phone && main ? (view==='invest'?'Portfolio':'Net worth') : position?.ticker || titles[view] || 'Position'} hidden={hidden}
    back={main||hidden?null:back} toggle={()=>{open('invest');hide(!hidden)}}
    add={()=>edit(view==='worth'?'property':'deposit')} addLabel={view==='worth'?'Add property':'Record activity'}>
    {!hidden && main && phone && <button className="portfolio-switch" onClick={()=>open(view==='invest'?'worth':'invest')}>{view==='invest'?'Net worth':'Investments'}</button>}
  </Top>
  if (hidden) return <div className="money-page" ref={root}>{top}<strong className="money-total">••••</strong><p>Reveal balances to review your portfolio.</p></div>
  const stocks=positions.filter(p=>p.account==='trading' && p.units>0).slice(0,3)
  const allocation=<>
    <h2>By account</h2>
    <div className="money-surface">{Object.entries(accounts).map(([id,value])=><div key={id}>
      <Line icon={id==='trading' ? (!stocks.length && Layers) : Sprout}
        leading={id==='trading' && stocks.length>0 && <div className="stock-stack">
          {stocks.map(p=><StockMark key={p.ticker} ticker={p.ticker} size={26}/>)}
        </div>} title={accountNames[id]} onClick={()=>open(id)} value={usd(value)}/>
      {total>0 && <progress aria-label={accountNames[id]+' allocation'} value={value} max={total} style={{accentColor:id==='sarwa'?'#00a992':undefined}}/>}
    </div>)}</div>
  </>
  const movement=<>
    <h2>Where the change came from</h2>
    <div className="money-surface">
      {period.opening && <p>{period.opening.date} – {current.date}</p>}
      <strong className="money-total">{signed(period.gain)}</strong>
      <Line title="Ending value" icon={TrendingUp} value={usd(total)}/>
      <Line title="Less starting value" icon={Layers} value={usd(period.opening?.marketTotal)}/>
      <Line title="Less net additions" icon={ArrowDownToLine} value={usd(period.flows)}/>
      <p className="money-note">{period.reason || (period.opening?'Dollar gain includes dividends. Transfers between brokers leave the total unchanged.':'Two comparable daily observations are needed to show gain.')}</p>
      {view!=='activity' && <Action onClick={()=>open('activity')}>See activity</Action>}
    </div>
  </>
  const links=<>
    <Line title="Activity" icon={History} onClick={()=>open('activity')}/>
    <Line title="Price sources" icon={RefreshCw} detail={summary.ready?'Last check · '+stamp(meta.syncedAt):'Check recorded or missing prices'} onClick={()=>open('prices')}/>
    <Line title="Three-year projection" detail={finance.milestone?'Goal · '+usd(finance.milestone):'Set a goal'} icon={Target} onClick={()=>open('project')}/>
    <Line title="Add stock" icon={Plus} onClick={()=>edit('add')}/>
  </>
  return <div className="money-page" ref={root}><section>
    {top}
    {main && !phone && <Options choices={{invest:'Investments',worth:'Net worth'}} active={view} change={open} label="Portfolio view"/>}
    {view==='invest' && <>
      <MarketView {...{period, range}} setRange={changeRange} summary={summary} cash={brokerCash(finance)} benchmark={quotes?.QQQ} meta={meta} onSelect={p=>open(keyOf(p),'invest')}/>
      <h2>Portfolio performance</h2>
      <Line icon={Layers} title="Starting value" detail={period.opening?.date} value={usd(period.opening?.marketTotal)}/>
      <Line icon={ArrowDownToLine} title="Net additions" value={signed(period.flows)} onClick={()=>open('activity')}/>
      <Line icon={TrendingUp} title="Investment gain" value={signed(period.gain)} onClick={()=>open('activity')}/>
      <div className="finance-single">{allocation}</div>{links}
    </>}
    {view==='worth' && <>
      <strong className="money-total">{usd(sheet.worth)}</strong>
      <p>{sheet.worth==null?'Review your balances to calculate net worth.':'Recorded assets less outstanding debt'}</p>
      <Line title="Investments" detail={summary.ready?'Includes broker cash':'Includes recorded values'} value={usd(total)} onClick={()=>open('invest')}/>
      <Line title="Cash outside brokers" detail={sheet.outside==null?'Confirm scope in Cash':stamp(cash.cashAsOf)} value={usd(sheet.outside)} onClick={()=>goTo('cash')}/>
      <Line title="Property" value={usd(sheet.property)}/>
      <Line title="Less debt" value={usd(sheet.debt)}/>
      <h2>Real estate <button onClick={()=>edit('property')}>Add property</button></h2>
      {finance.properties.map(p=><Line key={p.id} title={p.name} detail={p.date||'Date needed'} value={usd(p.currentValue)} onClick={()=>edit('property',p)}/>)}
      <h2>Liabilities <button onClick={()=>edit('debt')}>Add debt</button></h2>
      {(finance.debts||[]).map(p=><Line key={p.id} title={p.name} detail={p.date} value={usd(p.principal)} onClick={()=>edit('debt',p)}/>)}
      {!finance.scopeConfirmed && <><p>Confirm all property and liabilities are listed, including any mortgages. Empty lists count as zero.</p>
        <Action disabled={sheet.liquid==null||finance.properties.some(p=>!p.date)} onClick={()=>commit({...finance,scopeConfirmed:true},'Balances confirmed')}>Confirm assets and debt</Action></>}
      {(finance.valuations||[]).length>0 && <h2>Valuation history</h2>}
      {finance.valuations?.slice().reverse().map(v=><Line key={v.id} title={v.name} detail={v.date} value={usd(v.value)}/>)}
    </>}
    {account && <>
      <strong className="money-total">{usd(accounts[view])}</strong>
      <Line icon={Landmark} title="Broker cash" value={usd(brokerCash(finance,view))} onClick={()=>edit('deposit')}/>
      {positions.filter(p=>p.account===view).map(p=><Line key={keyOf(p)} icon={p.account!=='trading' && ChartPie}
        leading={p.account==='trading' && <StockMark ticker={p.ticker}/>} title={p.ticker}
        detail={<>{p.units??'Unknown'} shares{p.broker && <span className="stock-broker">{p.broker}</span>}</>}
        value={<>{usd(p.value)}<small className="stock-source">{p.pendingSplit?'Review split':p.missing?'Price needed':p.current?'Latest':p.quote?'Cached':'Recorded'}</small></>} onClick={()=>open(keyOf(p),view)}/>)}
      {view==='trading' && <Action onClick={()=>edit('add')}>Add stock</Action>}
    </>}
    {position && <Position position={position} finance={finance} quotes={quotes} meta={meta} edit={edit} save={commit}/>}
    {view==='project' && <Projection total={total} milestone={finance.milestone} save={milestone=>commit({...finance,milestone},'Goal saved')}/>}
    {view==='prices' && <>
      <p>Yahoo Finance · USD · {meta.status} · checked {stamp(meta.syncedAt)}</p>
      <Action disabled={meta.status==='loading'} onClick={()=>meta.refresh()}>Refresh prices</Action>
      {positions.map(p=><Line leading={p.account==='trading' && <StockMark ticker={p.ticker}/>} title={p.ticker+' · '+accountNames[p.account]} key={keyOf(p)} value={usd(p.quote?.price??p.price)}
        detail={p.pendingSplit?'Review split':p.quote?'Market · '+stamp(p.quote.marketAt)+' · fetched '+stamp(p.quote.fetchedAt):'Recorded · '+stamp(p.priceDate)} onClick={()=>open(keyOf(p),view)}/>)}
    </>}
    {view==='activity' && <>
      <div className="finance-single">{movement}</div>
      <Action onClick={()=>edit('deposit')}>Record activity</Action>
      <p className="money-note">For external deposits and withdrawals, update your outside cash balance separately.</p>
      {activity.slice().reverse().map(e=><Line key={e.id} title={[kinds[e.kind],e.ticker].filter(Boolean).join(' · ')}
        detail={e.date+' · '+accountNames[e.account]+(e.reset?' · New baseline':'')} value={e.amount?usd(e.amount):e.units!=null?e.units+' shares':null}/>)}
    </>}
  </section>
  <aside>{allocation}{view==='activity'||view==='invest'?movement:links}</aside>
  {active && form && (['property','debt'].includes(form.kind)?
    <ValuationForm {...props} initial={form.item} debt={form.kind==='debt'}/>:
    <ActivityForm {...props} initial={form.kind} holding={form.item} defaultAccount={account?view:'trading'} quotes={quotes} meta={meta}/>)}
  </div>
}
