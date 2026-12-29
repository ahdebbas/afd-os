import assert from 'node:assert/strict'
import test from 'node:test'
import { FINANCE, FITNESS } from './data.js'
import { migrateBeirutProgram } from './workoutPrograms.js'
import { createDraft, validDraft, sessionSnapshot, matchingHistory, logSet, scanDelta, previewTime } from './workoutSession.js'
import { foodWeek, signature, compareLifts, homePriority } from './mobile/day.js'
import { dailyForecast, purchaseScenario, reviseTerms, settleCash, undoSettlement, reconcileBalance } from './cashForecast.js'
import { termsForMonth } from './cashPulse.js'
import { investmentPeriod, postActivity, valuation, brokerCash, acceptSplit, investmentSummary, holdingGroups, balanceSheet } from './financeLedger.js'
import { mergeRecords, withDeadline } from './cloudRecords.js'
import { resetSaveState, persistRecord, saveSnapshot, retryDrafts, clearCloudSyncSink, matchesStored } from './cloudSync.js'
import { previewBackup, previewCheckpoint, commitBackup, validDataset } from './backup.js'

const date='2026-12-17'
const now=new Date(date+'T12:00:00')
const dayBefore='2026-12-16'
const entry={date,stamp:now.toISOString(),account:'trading',id:'entry'}
const quotes=(price,at=now)=>({MSFT:{price,currency:'USD',fetchedAt:at.toISOString(),marketAt:at.toISOString()}})
const initial={...FINANCE,msft:{shares:10,price:100,cost:800}}
const previous=new Date(dayBefore+'T12:00:00')
const baseline=valuation(initial,quotes(100,previous),'live',previous)
const period=finance=>investmentPeriod([baseline],valuation(finance,quotes(110),'live',now),finance.activity||[],30)

test('every current Qatar and Beirut session starts and saves only confirmed sets',()=>{
  for (const [programId,program] of [['current',FITNESS.program],['beirut',migrateBeirutProgram()]]) {
    for (const [idx,plan] of program.entries()) {
      const draft=createDraft({programId,idx,date,plan,now:+now})
      assert.ok(validDraft(draft),plan.name)
      assert.equal(sessionSnapshot(draft),null)
      assert.equal(logSet(draft,{kg:10,reps:1.2}),null)
      const next=logSet(draft,{kg:'15,5',reps:'8',now:+now})
      assert.ok(next.restUntil>+now)
      const edit=logSet({...next,editing:next.sets[0].id},{kg:16,reps:9})
      assert.equal(edit.sets[0].id,next.sets[0].id)
      assert.equal(edit.sets[0].completedAt,+now)
      const session=sessionSnapshot(edit,+now+123000)
      assert.equal(session.duration,123)
      assert.equal(session.sets.length,1)
      assert.deepEqual(session.weights,{[plan.exercises[0].name]:16})
      assert.ok(validDataset('afd-sessions',[session]))
      assert.ok(previewTime(edit,15,+now).queue[0].fits)
    }
  }
})

test('station evidence excludes legacy weights, other gyms and dissimilar loads',()=>{
  const plan={name:'Press',exercises:[{name:'Chest press',sets:'3×8',station:'seat 4'}]}
  const draft=createDraft({idx:0,programId:'current',plan,date:dayBefore,today:date})
  const first=sessionSnapshot(logSet(draft,{kg:20,reps:8}))
  const second=sessionSnapshot(logSet({...draft,date},{kg:25,reps:8}))
  const history=[first,second,{...first,programId:'beirut'},{date,weights:{Press:99}}]
  assert.equal(first.duration,null)
  assert.equal(matchingHistory(history,'current',draft.exercises[0]).length,2)
  assert.equal(matchingHistory(history,'current',{...draft.exercises[0],station:''}).length,0)
  assert.deepEqual(compareLifts(history,date).map(m=>[m.first,m.last]),[[20,25]])
  assert.equal(scanDelta({weight:78},{weight:77,smm:35},'smm'),null)
  assert.equal(homePriority({draft,urgent:true,hour:19}),'resume')
})

test('only reviewed days count, later edits invalidate coverage',()=>{
  const rows=[{uid:'1',name:'Egg',kcal:70,protein:6}]
  const coverage={[date]:{signature:signature(rows),targets:{kcal:2000}}}
  const week=foodWeek(date,{[date]:rows,[dayBefore]:rows},coverage)
  assert.equal(week.average('kcal'),70)
  assert.equal(week.met,1)
  assert.equal(foodWeek(date,{[date]:[{...rows[0],kcal:80}]},coverage).average('kcal'),null)
})

const cash={scope:'outside',cashAsOf:now.toISOString(),currentCash:2000,oneOffs:[],coverage:{},
  commitments:[{id:'rent',name:'Rent',dueDay:20,amount:200,startMonth:'2026-12'}]}
test('paying a reserved obligation preserves the forecast and cannot double charge',()=>{
  const plan=dailyForecast(cash,1000,now)
  assert.equal(plan.days.length,91)
  const paid=settleCash(cash,plan.next,'paid','payment',now)
  assert.equal(paid.currentCash,1800)
  assert.equal(dailyForecast(paid,1000,now).margin,plan.margin)
  assert.equal(settleCash(paid,plan.next,'paid','duplicate',now),paid)
  const undo=undoSettlement(paid,'payment',now)
  assert.equal(undo.currentCash,2000)
  assert.equal(dailyForecast(undo,1000,now).margin,plan.margin)
  const revised=reconcileBalance(paid,1750,'new',new Date(+now+10000))
  assert.equal(undoSettlement(revised,'payment',now),revised)
  assert.ok(validDataset('afd-cash-pulse',revised))
})

test('future terms preserve earlier amounts and scenarios respect shortfalls before a credit',()=>{
  const rule=reviseTerms(cash.commitments[0],{amount:350},'2027-01')
  assert.equal(termsForMonth(rule,'2026-12').amount,200)
  assert.equal(termsForMonth(rule,'2027-01').amount,350)
  const plan={buffer:100,margin:0,days:[{date:dayBefore,value:100},{date,value:100}]}
  assert.equal(purchaseScenario(plan,20,30,date).feasible,date)
  plan.days[0].value=90
  assert.equal(purchaseScenario(plan,20,30,date).feasible,null)
})

test('contributions, transfers, dividends and fees reconcile without moving actual cash',()=>{
  const deposit=postActivity(initial,{...entry,amount:500,kind:'deposit'})
  assert.equal(period(deposit).gain,100)
  assert.equal(postActivity(deposit,entry),deposit)
  const transfer=postActivity(deposit,{...entry,id:'2',amount:100,kind:'transfer'})
  assert.equal(brokerCash(transfer),500)
  assert.equal(brokerCash(transfer,'sarwa'),100)
  assert.equal(period(transfer).gain,100)
  const paid=postActivity(transfer,{...entry,id:'3',amount:10,kind:'payout'})
  const retained=postActivity(paid,{...entry,id:'4',amount:12,kind:'dividend'})
  const fee=postActivity(retained,{...entry,id:'5',amount:4,kind:'fee'})
  assert.equal(period(fee).gain,118)
  assert.equal(brokerCash(fee),508)
  assert.ok(validDataset('afd-finance',fee))
  assert.throws(()=>postActivity(fee,{...entry,id:'6',amount:1000,kind:'withdrawal'}))
  assert.equal(balanceSheet(fee,1608,cash).worth,null)
  assert.equal(balanceSheet({...fee,scopeConfirmed:true},1608,cash).worth,3608)
  assert.equal(balanceSheet({...fee,scopeConfirmed:true},1608,{...cash,scope:null}).worth,null)
})

test('a split holds recorded value until confirmation and restarts comparison',()=>{
  const split=postActivity(initial,{...entry,kind:'split',units:20,previous:10,ticker:'MSFT'})
  const pending=investmentSummary(split,quotes(100),'live',now)
  assert.equal(pending.ready,false)
  assert.equal(pending.total,1000)
  assert.equal(acceptSplit(split,pending.positions[0],quotes(100,previous).MSFT,now),null)
  const adjusted=acceptSplit(split,pending.positions[0],quotes(52).MSFT,now)
  assert.equal(adjusted.msft.cost,800)
  assert.equal(investmentSummary(adjusted,quotes(52),'live',now).total,1040)
  assert.equal(period(adjusted).gain,null)
  assert.equal(investmentSummary(initial,quotes(100,previous),'live',now).ready,false)
})

test('independent meals survive either resolution of a shared edit',()=>{
  const log=(kcal,uid)=>({[date]:[{uid:'shared',kcal},...uid?[{uid,kcal:1}]:[]]})
  const merged=mergeRecords('afd-food-log',log(10),log(11,'breakfast'),log(12,'dinner'))
  assert.equal(merged.conflicts.length,1)
  for (const side of ['local','remote']) {
    assert.equal(merged[side][date].length,3)
    assert.equal(merged[side][date][0].kcal,side==='local'?11:12)
  }
  assert.equal(mergeRecords('afd-food-log',log(10),log(10,'a'),log(10,'b')).conflicts.length,0)
})
test('read deadline aborts a stuck request',async()=>{
  let signal
  await assert.rejects(withDeadline(s=>{signal=s;return new Promise(()=>{})},5),/too long/)
  assert.equal(signal.aborted,true)
})

test('quota failures roll back, retained edits retry and checkpoint restores an absent key',async t=>{
  const records=new Map()
  let fail
  globalThis.window=new EventTarget()
  globalThis.localStorage={getItem:k=>records.get(k)??null,removeItem:k=>records.delete(k),
    setItem(k,v){if (k===fail) throw new Error('Full');records.set(k,v)}}
  t.after(()=>{clearCloudSyncSink();resetSaveState();delete globalThis.window;delete globalThis.localStorage})
  const weights='afd-weigh-ins'
  const file=data=>({text:async()=>JSON.stringify({app:'afd-os',version:1,data})})
  const before=[{date,weight:75}]
  await assert.rejects(previewBackup(file({[weights]:before,'afd-sessions':[{}]})))
  assert.equal(records.size,0)
  fail=weights
  assert.equal(persistRecord(weights,before),false)
  assert.deepEqual(saveSnapshot().failed,[weights])
  assert.equal(records.size,0)
  fail=null
  assert.ok(retryDrafts())
  const plan=await previewBackup(file({[weights]:[{date,weight:80}],'afd-food-log':{}}))
  const original=new Map(records)
  fail='afd-food-log'
  await assert.rejects(commitBackup(plan))
  assert.deepEqual(records,original)
  fail=null
  await commitBackup(plan)
  await commitBackup(await previewCheckpoint())
  assert.equal(records.get(weights),JSON.stringify(before))
  assert.ok(matchesStored('afd-food-log',null))
  assert.equal(records.has('afd-food-log'),false)
})


test('WHOOP handoff requires the matching browser and consumes the saved link once', async t=>{
  const {config,linkCookie,makeState,readState}=await import('../lib/whoop.js')
  const original=config.stateSecret
  config.stateSecret='test-only'
  t.after(()=>{config.stateSecret=original})
  let row
  const db={from:()=>({
    async upsert(value){row=value;return {error:null}},
    delete(){return this},
    eq(){return this},
    async select(){const data=row?[{key:row.key}]:[];row=null;return {data,error:null}}
  })}
  const {state,cookie}=await makeState('fixture',config.appUrl,db)
  assert.equal(await readState(state,'',db),null)
  assert.equal((await readState(state,linkCookie(cookie),db)).uid,'fixture')
  assert.equal(await readState(state,linkCookie(cookie),db),null)
})

test('prior cycles and stale readings never count as current-day energy guidance',async()=>{
  const {isFreshCycle,projectBurn}=await import('./whoopEnergy.js')
  const live={connected:true,start:new Date(date+'T00:00:00').toISOString(),measuredAt:now.toISOString(),kcal:900}
  assert.ok(isFreshCycle(live,now))
  assert.equal(projectBurn({...live,stale:true},now),null)
  assert.equal(projectBurn({...live,measuredAt:previous.toISOString()},now),null)
  assert.equal(projectBurn({...live,start:previous.toISOString()},now),null)
  assert.equal(projectBurn({...live,end:now.toISOString()},now),null)
})

test('holdings show full fractional position values and separate ETFs from stocks and cash',()=>{
  const finance={...initial,msft:{shares:10.25,price:90},
    sarwaTrade:{holdings:[{ticker:'SPTE',units:2,price:30},{ticker:'USD',value:20}]},
    sarwa:{holdings:[{ticker:'ISDW',units:1.5,price:50},{ticker:'USD',value:5}]}}
  const summary=investmentSummary(finance,{...quotes(101),QQQ:quotes(200).MSFT},'live',now)
  const [stocks,funds]=holdingGroups(summary.positions)
  assert.deepEqual(stocks.rows.map(p=>p.ticker),['MSFT'])
  assert.equal(stocks.total,1035.25)
  assert.deepEqual(funds.rows.map(p=>p.ticker),['SPTE','ISDW'])
  assert.equal(funds.total,135)
  assert.equal(stocks.total+funds.total+brokerCash(finance),summary.total)
})

test('incomplete prices leave affected subtotals unknown and value-only holdings stay visible',()=>{
  const groups=holdingGroups([
    {ticker:'MSFT',account:'trading',units:0,value:0},
    {ticker:'ABC',account:'trading',units:1,value:null},
    {ticker:'XYZ',account:'trading',instrumentType:'ETF',value:22},
    {ticker:'NEW',account:'trading',quote:{instrumentType:'ETF'},units:3,value:60},
  ])
  assert.equal(groups[0].total,null)
  assert.equal(groups[0].rows.length,1)
  assert.equal(groups[1].total,82)
})
