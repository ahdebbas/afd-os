import { useState } from 'react'
import { CalendarDays, Check, Circle, CircleCheck } from 'lucide-react'
import { useFood } from '../store'
import { combineItems } from '../nl'
import { shiftDay } from './trends'
import { MACROS, foodWeek, nutritionTotals } from './day'
import { todayKey } from '../dates'

const short = day => new Date(day+'T12:00:00').toLocaleDateString('en-US',{ month:'short', day:'numeric' })

function PickItems({ items, source, day, onDone, Plate }) {
  const { addEntries, addPreset } = useFood()
  const [selected, select] = useState([])
  const [combo, setCombo] = useState('')
  const [create, setCreate] = useState(false)
  const chosen = items.filter(item => selected.includes(item.uid))
  const totals = nutritionTotals(chosen)
  const submit = () => {
    if (!chosen.length) return
    if (create) {
      if (!combo.trim()) return
      const components = chosen.map(({name,kcal,protein,carbs,fat}) => ({name,kcal,protein,carbs,fat}))
      if (addPreset({name:combo.trim(), ...totals, category:'Meals', components}) === false) return
    } else if (!addEntries(chosen.map(item => ({...item, copiedFrom:source})), day)) return
    select([])
    onDone(create)
  }
  return items.length ? <>
    {items.map(item => <button className="day-line" key={item.uid} aria-pressed={selected.includes(item.uid)}
      onClick={() => select(prev => prev.includes(item.uid) ? prev.filter(id => id !== item.uid) : [...prev, item.uid])}>
      <Plate preset={item}/><span>{item.name}<small>{item.kcal} kcal · {item.protein || 0} g protein</small></span>
      {selected.includes(item.uid) ? <CircleCheck className="day-blue"/> : <Circle/>}
    </button>)}
    <label className="day-line"><input type="checkbox" checked={create} onChange={e=>setCreate(e.target.checked)}/>Save as a template instead</label>
    {create && <input className="day-input" placeholder="Template name" aria-label="Template name" value={combo} onChange={e=>setCombo(e.target.value)} maxLength={80}/>}
    <button className="day-primary" disabled={!chosen.length || (create && !combo.trim())} onClick={submit}>
      {create ? 'Save to plates' : 'Add '+totals.kcal+' kcal to '+(day === todayKey() ? 'today' : short(day))}
    </button>
    <p>Copies keep the original portions. {short(source)} stays unchanged.</p>
  </> : <p>No meals on {short(source)}. Choose another day.</p>
}

export function CopyMeals({ day, Plate, onDone }) {
  const {logs} = useFood()
  const [source, setSource] = useState(shiftDay(day,-1))
  return <div className="day-copy">
    <h2>{source === shiftDay(day,-1) ? 'Previous day' : source ? short(source) : 'Choose a day'} → {day === todayKey() ? 'Today' : short(day)}</h2>
    <label className="day-line"><CalendarDays/>Copy from<input type="date" aria-label="Copy from" value={source} max={shiftDay(day,-1)} onChange={e=>setSource(e.target.value)}/></label>
    {source && source < day && <PickItems key={source} source={source} items={logs[source] || []} day={day} Plate={Plate} onDone={onDone}/>}
  </div>
}

export function Coverage({ end, onDay, replay = false }) {
  const {logs, coverage, targets} = useFood()
  const [goal, setGoal] = useState(String(targets.kcal))
  const week = foodWeek(end,logs,coverage)
  const actual = week.complete.filter(d => Number.isFinite(d.target))
  return <section className="day-coverage" aria-label="7-day nutrition trend">
    <h2>{replay ? 'Replay a goal' : 'Food coverage'}</h2>
    <p>{short(week.days[0].day)} – {short(end)} · {week.complete.length}/7 days complete</p>
    {replay && <label>Try a calorie ceiling<input type="number" min="1" step="1" inputMode="numeric" className="day-input" value={goal} onChange={e=>setGoal(e.target.value)}/></label>}
    {week.complete.length > 0 && <>
      <strong className="m-value">{replay ? (+goal > 0 ? week.complete.filter(d => d.kcal <= +goal).length+' of '+week.complete.length+' days' : 'Enter a goal') : week.average('kcal')+' kcal'}</strong>
      <p>{replay ? 'At or below the trial goal. Saved targets stay unchanged.' : 'Daily average · '+week.average('protein')+' g protein · '+week.average('carbs')+' g carbs · '+week.average('fat')+' g fat'}</p>
      {actual.length > 0 && <p>{week.met} of {actual.length} at or below their recorded calorie goal.</p>}
    </>}
    {week.days.map(d => <button className="day-line" key={d.day} onClick={()=>onDay(d.day)}>
      {d.complete ? <CircleCheck className="day-blue"/> : <Circle/>}<span>{short(d.day)}</span>
      {d.complete ? d.kcal+' kcal' : d.count ? 'Partial' : 'No log'}
    </button>)}
    <p>Only days you mark complete count toward averages. Editing a meal reopens that day.</p>
  </section>
}

export function Ingredients({ form, setForm }) {
  const change = (index, key, value) => {
    const components = form.components.map((part,i)=> i !== index ? part : {...part, [key]:value})
    const meal = combineItems(components.map(item=>({...item,...nutritionTotals([item])})))
    setForm({...form, components, ...Object.fromEntries(MACROS.map(k=>[k,String(meal[k])]))})
  }
  return <details className="day-parts">
    <summary><Check size={16}/>Review {form.components.length} ingredients</summary>
    {form.components.map((part,index)=><fieldset key={index}>
      <input className="day-input" required aria-label={'Ingredient '+(index+1)} value={part.name} onChange={e=>change(index,'name',e.target.value)}/>
      <div className="food-review-nutrients grid grid-cols-4 gap-2">
        {MACROS.map(k=><label key={k}>{k}<input className="day-input" required type="number" min="0" step="any" inputMode="decimal" value={part[k]} onChange={e=>change(index,k,e.target.value)}/></label>)}
      </div>
    </fieldset>)}
    <p>Changing a component recalculates the totals. You can adjust the final totals below.</p>
  </details>
}
