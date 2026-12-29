import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Plus, Search, Undo2 } from 'lucide-react'
import { useFood } from './store'
import { FoodImage } from './FoodImage'
import { FOOD_CATEGORIES, foodInCategory, isArlaProteinPudding } from './usualFoods'
import { todayKey } from './dates'
import { Sheet } from './ui'

function servingKey(item) {
  return JSON.stringify([item.name.trim().toLowerCase(), ...['kcal', 'protein', 'carbs', 'fat'].map(key => Number(item[key] || 0))])
}

function FoodPhotoCredits({ items }) {
  const hasTawook = items.some(item => item.id === 'p8')
  const arla = items.find(isArlaProteinPudding)
  if (!hasTawook && !arla) return null
  return <div className="food-photo-credits">
    {hasTawook && <p className="food-photo-credit">Illustrative tawook photo (cropped): <a href="https://commons.wikimedia.org/wiki/File:Tawook_breast_platter.jpg" target="_blank" rel="noreferrer">Marwan</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.</p>}
    {arla && <p className="food-photo-credit">Arla Protein product image: <a href={/chocolate/i.test(arla.name) ? 'https://www.arlafoods.co.uk/brands/protein/chocolate-pudding-200g/' : 'https://www.arla.ph/brands/arla-protein/pudding-vanilla-200g/'} target="_blank" rel="noreferrer">Arla</a>.</p>}
  </div>
}

export function MealPicker({ day = todayKey(), onLogged, onManage, manageOpen = false }) {
  const { presets, logs, addEntry } = useFood()
  const [browsing, setBrowsing] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const recent = useMemo(() => {
    const latest = new Map()
    for (const date of Object.keys(logs).filter(date => date <= day).sort().reverse()) {
      for (const item of [...logs[date]].reverse()) {
        const key = servingKey(item)
        if (!latest.has(key)) latest.set(key, item)
      }
    }
    return [...latest.values()]
  }, [logs, day])
  const savedKeys = new Set(presets.map(servingKey))
  const matches = item => item.name.toLowerCase().includes(query.trim().toLowerCase())
  const renderChoice = item => <button key={item.uid || item.id} type="button" onClick={() => {
    if (addEntry(item, day)) onLogged?.()
  }} aria-label={'Log ' + item.name + ', ' + item.kcal + ' kcal'}>
    <FoodImage item={item} className="food-choice-visual" />
    <span><strong>{item.name}</strong><small>{item.kcal} kcal · {item.protein || 0} g protein{item.portion && item.portion !== 1 ? ' · ' + item.portion + '× portion' : ''}</small></span>
    <Plus size={18} aria-hidden="true" />
  </button>
  const found = browsing ? [...presets, ...recent.filter(item => !savedKeys.has(servingKey(item)))].filter(matches) : []
  const choices = category === 'All' ? presets : presets.filter(item => foodInCategory(item, category))
  return <section className="food-usuals" aria-label="Quick food">
    <header><h3>{browsing ? 'Find food' : 'Recently logged'}</h3>
      <button type="button" aria-expanded={browsing} onClick={() => { setBrowsing(!browsing); setQuery('') }}>
        {browsing ? 'Close search' : <><Search size={15}/>Find food</>}
      </button>
    </header>
    {browsing ? <>
      <input type="search" autoFocus className="day-input" aria-label="Search saved foods and past meals" placeholder="Search foods or restaurants" value={query} onChange={event => setQuery(event.target.value)} />
      <div className="food-choice-list food-picker-results">{found.map(renderChoice)}</div>
      {!found.length && <p role="status">No saved foods or past meals match “{query}”.</p>}
      <FoodPhotoCredits items={found} />
    </> : <>
      {recent.length > 0
        ? <div className="food-choice-list">{recent.slice(0, 3).map(renderChoice)}</div>
        : <p className="food-picker-empty">Your recently logged meals will appear here.</p>}
      <section className="food-picker-library" aria-label="Saved meals">
        <div className="food-library-heading"><h3>Saved meals</h3>
          {onManage
            ? <button type="button" className="food-manage-button" aria-expanded={manageOpen}
                aria-label={manageOpen ? 'Hide saved food manager' : 'Manage saved foods'} onClick={onManage}>
                {manageOpen ? 'Hide' : 'Manage'}
              </button>
            : <span>Swipe or scroll</span>}
        </div>
        <div className="food-library-filters" role="group" aria-label="Filter saved meals">
          {['All', ...FOOD_CATEGORIES].map(name => <button key={name} type="button" aria-pressed={category === name}
            onClick={() => setCategory(name)}>{name}</button>)}
        </div>
        {choices.length > 0 ? <div key={category} className="food-library-rail" aria-label={`${category} saved foods`}>
          {choices.map(item => {
            return <button key={item.id} type="button" className="food-library-item"
              onClick={() => { if (addEntry(item, day)) onLogged?.() }}
              aria-label={'Log ' + item.name + ', ' + item.kcal + ' kcal'}>
              <span className="food-library-image" aria-hidden="true">
                <FoodImage item={item} className="food-library-visual" />
                <span className="food-library-add"><Plus size={16}/></span>
              </span>
              <strong>{item.name}</strong><small>{item.kcal} kcal · {item.protein || 0} g protein</small>
            </button>
          })}
        </div> : <p className="food-picker-empty">No saved foods in {category.toLowerCase()} yet.</p>}
        <FoodPhotoCredits items={[...choices, ...recent.slice(0, 3)]} />
      </section>
    </>}
  </section>
}

export function FoodUndo() {
  const { removed, undoRemoval } = useFood()
  if (!removed) return null
  return <div className="food-undo" role="status">
    <span>{removed.items.length === 1 ? removed.items[0].entry.name : `${removed.items.length} entries`} removed · {removed.day}</span>
    <button onClick={undoRemoval}><Undo2 size={16} /> Undo</button>
  </div>
}

export function RecentMeals({ day, onLogged, empty = null }) {
  const { logs, addEntry } = useFood()
  const names = new Set()
  const recent = Object.keys(logs).filter(date => date <= day).sort().reverse().flatMap(date => [...logs[date]].reverse())
    .filter(entry => {
      if (names.has(entry.name)) return false
      names.add(entry.name)
      return true
    }).slice(0, 4)
  if (!recent.length) return empty
  return <section className="food-recent" aria-label="Repeat a recent meal">
    <h2>Recent meals</h2>
    <div>{recent.map(entry => <button key={entry.name} type="button" onClick={() => {
      if (addEntry(entry, day) !== false) onLogged?.()
    }} title={`Repeat ${entry.name}`}>
      <Plus size={16} /><span>{entry.name}<small>{entry.kcal} kcal</small></span>
    </button>)}</div>
  </section>
}

export function FoodEntryEditor({ entry, day, onClose }) {
  const { updateEntry } = useFood()
  const [form, setForm] = useState(() => ({ name: entry.name, kcal: entry.kcal, protein: entry.protein || 0, carbs: entry.carbs || 0, fat: entry.fat || 0 }))
  const [portion, setPortion] = useState('1')
  const scale = value => {
    setPortion(value)
    if (!(Number(value) > 0)) return
    setForm(previous => ({ ...previous, ...Object.fromEntries(['kcal', 'protein', 'carbs', 'fat'].map(key => [key, Math.round((entry[key] || 0) * Number(value))])) }))
  }
  return createPortal(<Sheet open onClose={onClose} title="Edit meal">
    <form className="food-entry-editor" onSubmit={event => {
      event.preventDefault()
      updateEntry(entry.uid, { name: form.name.trim(), ...Object.fromEntries(['kcal', 'protein', 'carbs', 'fat'].map(key => [key, Number(form[key])])), portion: (entry.portion || 1) * Number(portion) }, day)
      onClose()
    }}>
      <p>{day}</p>
      <label>Name<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
      <label>Portion multiplier<input type="number" min="0.01" step="any" required value={portion} onChange={event => scale(event.target.value)} /></label>
      <div className="food-editor-macros">{['kcal', 'protein', 'carbs', 'fat'].map(key => <label key={key}>{key === 'kcal' ? 'Calories' : `${key} (g)`}
        <input type="number" min="0" step="any" required value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} />
      </label>)}</div>
      <button className="cash-action" type="submit" disabled={!form.name.trim()}><Check size={16} /> Save meal</button>
    </form>
  </Sheet>, document.body)
}