import { FOOD_CATEGORIES, foodInCategory, foodPhoto, foodPhotoIndex } from '../usualFoods'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Apple, Beef, ChevronLeft, ChevronRight, ClipboardList, Coffee, Cookie, Drumstick, Egg, Fish, LoaderCircle, Milk, Salad, Sandwich, Scale, Camera, UtensilsCrossed, Wheat, X, Plus, Pencil, ArrowUp, Check } from 'lucide-react'
import { Nutrition } from '../mobile/Widgets'
import { shiftDay } from '../mobile/trends'
import { useFood } from '../store'
import { CopyMeals, Ingredients } from '../mobile/FoodReview'
import { isComplete } from '../mobile/day'
import { Label, DayStrip, Sheet } from '../ui'
import { dateKey, todayKey } from '../dates'
import { revealScreenSection, useClock } from '../hooks'
import { combineItems, prepareFoodPhoto, requestFoodImageAnalysis, requestFoodTextAnalysis } from '../nl'
import { useOs } from '../os'
import { fetchWhoopCalories, WHOOP_POLL_MS } from '../whoop'
import { WhoopBudgetFooter } from '../whoopInsights'
import { FoodImage } from '../FoodImage'
import { FoodEntryEditor, FoodUndo, RecentMeals, MealPicker } from '../FoodActions'

const FOOD_CATEGORY_MAP = {
  protein: { Icon: Egg, color: 'var(--acc-food)' },
  carb: { Icon: Wheat, color: 'var(--warn)' },
  dairy: { Icon: Milk, color: 'var(--acc-os)' },
  meat: { Icon: Beef, color: 'var(--down)' },
  poultry: { Icon: Drumstick, color: 'var(--acc-fin)' },
  fish: { Icon: Fish, color: 'var(--acc-fit)' },
  veg: { Icon: Salad, color: 'var(--up)' },
  fruit: { Icon: Apple, color: 'var(--fuel-carbs)' },
  drink: { Icon: Coffee, color: 'var(--ink-2)' },
  snack: { Icon: Cookie, color: 'var(--acc-os)' },
  meal: { Icon: Sandwich, color: 'var(--acc-fin)' },
  other: { Icon: UtensilsCrossed, color: 'var(--ink-2)' },
}

function foodCategory(item = {}) {
  if (item.foodCategory && FOOD_CATEGORY_MAP[item.foodCategory]) return item.foodCategory
  const name = (item.name || '').toLowerCase()
  if (/egg|white/.test(name)) return 'protein'
  if (/cottage|cheese|milk|latte/.test(name)) return 'dairy'
  if (/chicken|tawook/.test(name)) return 'poultry'
  if (/beef|steak/.test(name)) return 'meat'
  if (/salmon|fish|shrimp/.test(name)) return 'fish'
  if (/veggie|salad|zucchini|avocado/.test(name)) return 'veg'
  if (/banana|apple|fruit/.test(name)) return 'fruit'
  if (/coffee|latte|drink|shake|isolate/.test(name) || item.category === 'Drinks') return 'drink'
  if (/brownie|cookie|choc|sweet/.test(name) || item.category === 'Snacks') return 'snack'
  if (/bread|rice|potato|pasta|pizza/.test(name)) return 'carb'
  if (item.category === 'Meals') return 'meal'
  return 'other'
}

export const FoodIcon = ({ item, size = 20 }) => {
  const { Icon } = FOOD_CATEGORY_MAP[foodCategory(item)]
  return <Icon size={size} strokeWidth={2.25} />
}

function FoodPlate({ preset }) {
  const image = foodPhoto(preset)
  const photo = foodPhotoIndex(preset?.name)
  if (image || photo >= 0) return <FoodImage item={preset} className="m-photo" />
  const tone = FOOD_CATEGORY_MAP[foodCategory(preset)].color
  return (
    <div className="food-plate" style={{ '--plate-tone': tone }} aria-hidden="true">
      <span className="food-plate-glow" />
      <span className="food-plate-dish food-plate-emoji">{preset?.emoji || <FoodIcon item={preset} size={20} />}</span>
    </div>
  )
}

const macroLine = entry => `${entry.protein || 0}P · ${entry.carbs ?? 0}C · ${entry.fat ?? 0}F`

// Portion multipliers for logging a fraction (or multiple) of a plate.
const PORTION_OPTIONS = [0.25, 0.5, 0.75, 1, 1.5, 2]
const FRAC_GLYPH = { 0.25: '¼', 0.5: '½', 0.75: '¾', 1: '1', 1.5: '1½', 2: '2' }
const fracLabel = f => FRAC_GLYPH[f] || `${+(+f).toFixed(2)}×`
// Scale a plate's macros by a portion factor, rounding to whole numbers.
const scalePreset = (p, f) => ({
  ...p,
  kcal: Math.round((p.kcal || 0) * f),
  protein: Math.round((p.protein || 0) * f),
  carbs: Math.round((p.carbs || 0) * f),
  fat: Math.round((p.fat || 0) * f),
  portion: f,
})

function dayNote(entries, totals, remaining, isToday, proteinTarget) {
  if (!entries.length) return isToday ? 'Log your first meal to track today’s totals.' : 'No meals were logged on this day.'
  if (remaining < 0) return `${Math.abs(remaining).toLocaleString()} kcal above target.`
  if (totals.protein >= proteinTarget) return 'Protein target reached.'
  return `${Math.max(0, Math.round(proteinTarget - totals.protein))} g of protein left to reach your target.`
}

function JournalEntry({ entry, preset, canRemove, onRemove, onEdit, count = 1, hideTime = false }) {
  const Meal = canRemove ? 'button' : 'div'
  return (
    <article className="food-journal-entry">
      <Meal className="meal-edit" onClick={canRemove ? onEdit : undefined}
        aria-label={canRemove ? `Edit ${entry.name}` : undefined} aria-haspopup={canRemove ? 'dialog' : undefined}>
        <FoodPlate preset={preset || entry} />
        <div className="food-journal-content min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold t1 leading-tight truncate">{entry.name}{entry.estimated ? ' · est.' : ''}{entry.portion && entry.portion !== 1 ? ` · ${fracLabel(entry.portion)}` : ''}{count > 1 ? ` ×${count}` : ''}</h3>
              {!hideTime && entry.time && <p className="text-[11px] t3 mt-0.5">{entry.time}</p>}
            </div>
            <div className="text-right shrink-0">
              <div className="text-[13px] font-bold t1">{entry.kcal * count}</div>
              <div className="text-[9px] t3 uppercase tracking-[0.12em]">kcal</div>
            </div>
          </div>
          <div className="m-meal-macros t3">{count > 1 ? macroLine({ protein: (entry.protein || 0) * count, carbs: (entry.carbs || 0) * count, fat: (entry.fat || 0) * count }) : macroLine(entry)}</div>
        </div>
        {canRemove && <Pencil size={15} aria-hidden="true"/>}
      </Meal>
      {canRemove && <div className="food-journal-actions flex items-center gap-1">
          <button onClick={onRemove} aria-label={`Remove ${entry.name}${count > 1 ? ' group' : ''}`} className="food-delete press">
            <X size={12} strokeWidth={2.6} />
          </button>
        </div>}
    </article>
  )
}

export default function Food({ active = true }) {
  const { presets, logs, targetsFor, coverage, toggleComplete, addEntry, removeEntry, addPreset, removePreset, updatePreset } = useFood()
  const os = useOs()
  const now = useClock()
  const today = dateKey(now)
  const [pickedDate, setDate] = useState(null)
  const date = pickedDate || today
  const targets = targetsFor(date)
  const isToday = date === today
  const canEdit = date <= today
  const [copy, setCopy] = useState(null)
  const [entryEditor, setEntryEditor] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const composerRef = useRef(null)
  const journalRef = useRef(null)
  const [calendar, setCalendar] = useState(false)
  const [expanded, setExpanded] = useState(false)

  // WHOOP: calories burned for the current cycle. Pulled once on mount (today only).
  const [whoop, setWhoop] = useState(null)
  useEffect(() => {
    if (!active) return
    let alive = true
    const loadWhoop = async () => {
      const data = await fetchWhoopCalories()
      if (alive) setWhoop(data)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void loadWhoop()
    }

    // Clean the ?whoop=… param left by the OAuth redirect, then load burn data.
    if (new URLSearchParams(window.location.search).get('whoop')) {
      window.history.replaceState({}, '', window.location.pathname)
    }
    void Promise.resolve().then(loadWhoop)

    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void loadWhoop()
    }, WHOOP_POLL_MS)
    window.addEventListener('focus', onVisibility)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      alive = false
      clearInterval(id)
      window.removeEventListener('focus', onVisibility)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [active])

  // Past days remain editable. Future days cannot receive new entries.
  const entries = logs[date] || []
  const totals = entries.reduce(
    (a, e) => ({ kcal: a.kcal + e.kcal, protein: a.protein + (e.protein || 0), carbs: a.carbs + (e.carbs || 0), fat: a.fat + (e.fat || 0) }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  )
  const complete = isComplete(entries, coverage[date])
  const remaining = targets.kcal - totals.kcal
  const dayStatus = key => {
    if (key === todayKey()) return 'today'
    const day = logs[key]
    if (!day || day.length === 0) return 'empty'
    const k = day.reduce((a, e) => a + e.kcal, 0)
    if (!isComplete(day, coverage[key])) return 'partial'
    return k <= coverage[key].targets?.kcal ? 'win' : 'miss'
  }

  const changeDay = value => {
    closeCustomForm()
    setPortionFor(null)
    setEntryEditor(null)
    setCalendar(false)
    setDate(value === today ? null : value)
  }

  const [editMode, setEditMode] = useState(false)
  const [activeCategory, setActiveCategory] = useState('Meals')
  // Portion picker: which plate is being scaled, plus the custom multiplier text.
  const [portionFor, setPortionFor] = useState(null)
  const [portionVal, setPortionVal] = useState('')
  const blankForm = { name: '', kcal: '', protein: '', carbs: '', fat: '', category: 'Meals', save: false, editId: null }
  const [form, setForm] = useState(blankForm)
  const [composerText, setComposerText] = useState('')
  const [analysisStatus, setAnalysisStatus] = useState('idle')
  const [analysisError, setAnalysisError] = useState('')
  const photoLibraryInputRef = useRef(null)
  const analysisRequestRef = useRef({ id: 0, controller: null })

  useEffect(() => () => analysisRequestRef.current.controller?.abort(), [])

  const cancelFoodAnalysis = () => {
    analysisRequestRef.current.controller?.abort()
    analysisRequestRef.current = { id: analysisRequestRef.current.id + 1, controller: null }
    setAnalysisStatus('idle')
    setAnalysisError('')
  }

  const closeCustomForm = () => {
    cancelFoodAnalysis()
    setShowForm(false)
    setForm(blankForm)
  }

  const openDay=useEffectEvent(day=>{
    if (day!==date) changeDay(day)
    if (day===today) setDate(null)
  })
  useEffect(() => {
    let frame
    const onOpen = event => {
      cancelAnimationFrame(frame)
      openDay(event.detail?.day || todayKey())
      if (event.detail === 'copy') { setCopy(todayKey()); return }
      frame = requestAnimationFrame(() => revealScreenSection(event.detail === 'journal' ? journalRef.current : composerRef.current))
    }
    window.addEventListener('afd-open-food', onOpen)
    return () => { window.removeEventListener('afd-open-food', onOpen); cancelAnimationFrame(frame) }
  }, [])

  const runFoodAnalysis = async getItems => {
    cancelFoodAnalysis()
    const id = analysisRequestRef.current.id + 1
    const controller = new AbortController()
    analysisRequestRef.current = { id, controller }
    const timeout=setTimeout(()=>controller.abort(new DOMException('Food analysis timed out. Try again or enter macros manually.','TimeoutError')),35000)
    setEditMode(false)
    setPortionFor(null)
    setForm(blankForm)
    setShowForm(true)
    setAnalysisStatus('loading')

    try {
      const components = await getItems(controller.signal)
      const meal = combineItems(components)
      if (analysisRequestRef.current.id !== id) return false
      setForm({
        ...blankForm,
        components, name: meal.name,
        kcal: String(meal.kcal),
        protein: String(meal.protein),
        carbs: String(meal.carbs),
        fat: String(meal.fat),
      })
      setAnalysisStatus('success')
      return true
    } catch (error) {
      if (error?.name === 'AbortError' || analysisRequestRef.current.id !== id) return false
      const message = error?.message || 'Could not analyze this food'
      setAnalysisStatus('error')
      setAnalysisError(message)
      os?.announce(message, 'var(--down)')
      return false
    } finally {
      clearTimeout(timeout)
      if (analysisRequestRef.current.id === id) analysisRequestRef.current.controller = null
    }
  }

  const analyzePhoto = async event => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const description = composerText.trim()
    const success = await runFoodAnalysis(async signal => {
      const photo = await prepareFoodPhoto(file)
      return requestFoodImageAnalysis({ ...photo, ...(description ? { text: description } : {}) }, { signal })
    })
    if (success) setComposerText('')
  }

  const analyzeText = async () => {
    const description = composerText.trim()
    if (!description) return
    const success = await runFoodAnalysis(signal => requestFoodTextAnalysis(description, { signal }))
    if (success) setComposerText('')
  }

  // Open the form prefilled to edit an existing preset's macros/name/category.
  const openEdit = p => {
    cancelFoodAnalysis()
    setForm({ name: p.name, kcal: String(p.kcal), protein: String(p.protein ?? ''), carbs: String(p.carbs ?? ''),
      fat: String(p.fat ?? ''), category: p.category === 'Restaurants' ? 'Meals' : p.category || 'Meals', save: false, editId: p.id })
    setShowForm(true)
    setEditMode(false)
  }

  const CATEGORIES = FOOD_CATEGORIES
  const filteredPresets = presets.filter(p => foodInCategory(p, activeCategory))

  const afterCopy = template => {
    setCopy(null)
    if (template) os.announce('Saved to Meals')
  }
  const presetByName = useMemo(() => new Map(presets.map(p => [p.name, p])), [presets])
  const journalGroups = entries.map(entry => ({ entry, items: [entry] }))

  // Log a scaled portion of a plate, then close the picker.
  const addPortion = (p, f) => {
    if (!(f > 0)) return
    addEntry(scalePreset(p, f), date)
    setPortionFor(null)
    setPortionVal('')
  }

  const submitCustom = () => {
    if (!form.kcal.trim()) {
      os?.announce('Enter calories before saving the meal.', 'var(--down)')
      return
    }
    if (['kcal', 'protein', 'carbs', 'fat'].some(key => !Number.isFinite(Number(form[key])) || Number(form[key]) < 0)) {
      os?.announce('Enter non-negative nutrition values', 'var(--down)')
      return
    }
    const item = {
      name: form.name || 'Custom',
      kcal: +form.kcal || 0,
      protein: +form.protein || 0,
      carbs: +form.carbs || 0,
      fat: +form.fat || 0,
      category: form.category,
      ...(form.components ? { components:form.components, estimated:true } : {}),
    }
    if (form.editId) {
      updatePreset(form.editId, item) // edit existing preset, don't log it
    } else {
      if (addEntry({ ...item, emoji: '🍽️' }, date) === false) return
      if (form.save) {
        addPreset({ ...item, emoji: '🍽️' })
        setActiveCategory(item.category)
        os?.announce(`Preset saved to ${item.category}`, 'var(--acc-food)')
      }
    }
    closeCustomForm()
  }

  return (
    <div className="module-layout food-layout food-journal ios-food space-y-4" style={{ '--acc': 'var(--acc-food)' }}>
      <div className="duo-food-main">
      <div className="m-title">
        <h1>Food</h1>
        <div className="m-picker">
          <button aria-label="Previous day" onClick={() => changeDay(shiftDay(date,-1))}><ChevronLeft/></button>
          <button aria-label="Food calendar" aria-expanded={calendar} onClick={() => setCalendar(!calendar)}>{isToday ? 'Today, ' : ''}{new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short', day:'numeric'})}</button>
          <button aria-label="Next day" onClick={() => changeDay(shiftDay(date,1))} disabled={date >= todayKey()}><ChevronRight/></button>
        </div>
      </div>
      {calendar && <DayStrip value={date} onChange={changeDay} status={dayStatus}/>}
      <div className="food-workspace">
      <Nutrition summary goals={targets} entries={entries} totals={totals} onOpenLabel="View food log" onOpen={() => revealScreenSection(journalRef.current)}/>
      <FoodUndo />
        {canEdit && <section className="food-entry-panel" ref={composerRef} tabIndex={-1} aria-labelledby={canEdit ? 'food-entry-title' : undefined}>
          <div className="food-entry-head">
            <div>
              <h2 id="food-entry-title"><Salad/>Log a meal</h2>
            </div>
          </div>
          <MealPicker day={date} manageOpen={expanded} onManage={() => {
            setExpanded(open => !open)
            setEditMode(false)
          }} />
          <div className="food-composer">
            <button type="button" onClick={() => photoLibraryInputRef.current?.click()} disabled={analysisStatus === 'loading'}
              className="food-entry-upload press" aria-label="Upload a food photo" title="Upload a food photo">
              <Camera size={20}/>
            </button>
            <input value={composerText} onChange={event => setComposerText(event.target.value)} maxLength={600}
              onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && analysisStatus !== 'loading') { event.preventDefault(); void analyzeText() } }}
              placeholder="What did you eat?" aria-label="Describe what you ate" className="food-composer-field" />
            <button type="button" onClick={() => void analyzeText()} disabled={analysisStatus === 'loading' || !composerText.trim()}
              className="food-composer-send press" aria-label="Estimate nutrition">
              <ArrowUp size={15} strokeWidth={3} aria-hidden="true" />
            </button>
            <input ref={photoLibraryInputRef} type="file" accept="image/jpeg,image/png,image/webp"
              onChange={analyzePhoto} className="hidden" aria-label="Food photo" />
          </div>

          <small className="day-caption">Gemini estimates submitted text or photos. Check before saving.</small>
          <button type="button" className="food-manual-link" aria-expanded={showForm && !form.editId}
            onClick={() => { if (showForm) closeCustomForm(); else { cancelFoodAnalysis(); setShowForm(true); setEditMode(false); setPortionFor(null); setForm(blankForm) } }}>
            {showForm && !form.editId ? <X size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
            {showForm && !form.editId ? 'Close meal details' : 'Enter macros manually'}
          </button>
          {showForm && !form.editId && (
            <form className="food-form-sheet food-review-form" onSubmit={event => { event.preventDefault(); submitCustom() }}>
              <h3>{analysisStatus === 'success' ? 'Review estimate' : 'Meal details'}</h3>
              {analysisStatus === 'loading' && (
                <p className="food-photo-status" role="status"><LoaderCircle size={13} className="food-photo-spinner" /> Estimating nutrition...</p>
              )}
              {analysisStatus === 'success' && (
                <p className="food-photo-status" role="status">Estimate ready. Review before saving.</p>
              )}
              {analysisStatus === 'error' && (
                <p className="food-photo-status food-photo-error" role="alert">{analysisError}</p>
              )}
              {form.components && <Ingredients form={form} setForm={setForm}/>}
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                placeholder="Food name" aria-label="Food name" className="field w-full rounded-2xl px-4 py-3 text-sm outline-none" />
              <div className="food-review-nutrients grid grid-cols-4 gap-2">
                {['kcal', 'protein', 'carbs', 'fat'].map(f => (
                  <label key={f}>{f === 'kcal' ? 'Calories' : `${f} (g)`}
                    <input value={form[f]} onChange={e => setForm({ ...form, [f]: e.target.value })} aria-label={f} type="number" min="0" step="any" inputMode="decimal" required={f === 'kcal'}
                      className="field w-full rounded-2xl px-2 py-3 text-sm outline-none text-center mono" />
                  </label>
                ))}
              </div>
              <div className="food-categories">
                {CATEGORIES.map(cat => (
                  <button key={cat} type="button" onClick={() => setForm({ ...form, category: cat })}
                    aria-pressed={form.category === cat}
                    className={`press mono text-[10px] tracking-[0.12em] uppercase font-semibold rounded-full px-3 py-1.5 flex-shrink-0 ${
                      form.category === cat ? 'acc-chip' : 'chip t2'
                    }`}>
                    {cat}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2.5 text-sm t2 py-1 px-1 font-medium cursor-pointer">
                <input type="checkbox" checked={form.save} onChange={e => setForm({ ...form, save: e.target.checked })}
                  className="w-4 h-4" style={{ accentColor: 'var(--acc)' }} />
                Save as preset
              </label>
              <button type="submit" className="food-review-save press" disabled={!form.kcal || analysisStatus === 'loading'}>
                <Check size={16} aria-hidden="true" /> Log meal
              </button>
            </form>
          )}
        </section>}

      {canEdit && expanded && (
      <section className="food-presets" aria-label="Plates">
        <div className="flex items-center justify-between px-1 mb-3">
          <Label>Plates</Label>
          <button onClick={() => { setEditMode(!editMode); closeCustomForm() }} className="food-link press"
            aria-label={editMode ? 'Finish editing plates' : 'Edit plates'} aria-pressed={editMode}>
            {editMode ? 'Done' : 'Edit plates'}
          </button>
        </div>
        {!editMode && <RecentMeals day={date} />}
        <div className="food-categories food-plate-categories" role="group" aria-label="Plate categories">
          {CATEGORIES.map(cat => (
            <button key={cat} onClick={() => setActiveCategory(cat)} aria-pressed={activeCategory === cat}
              className={`press flex-shrink-0 mono text-[10px] tracking-[0.14em] uppercase font-semibold rounded-full px-3.5 py-1.5 transition-colors ${
                activeCategory === cat ? 'acc-chip' : 'chip t2'
              }`}>
              {cat}
            </button>
          ))}
        </div>

        <div className="food-plates-rail">
          {filteredPresets.map(p => (
            <article key={p.id} className="food-preset-card">
              <button className="food-preset-add press" onClick={() => editMode ? openEdit(p) : addEntry(p, date)} aria-label={editMode ? `Edit ${p.name}` : `Add ${p.name}`}>
              <div className="food-preset-heading">
                <FoodPlate preset={p} />
                <span className="food-preset-name">{p.name}</span>
                <span aria-hidden="true" className="food-preset-add-icon">
                  {editMode ? <Pencil size={12} strokeWidth={2.5} /> : <Plus size={13} strokeWidth={3} />}
                </span>
              </div>
              <span className="food-preset-macros">
                {['protein', 'carbs', 'fat'].map(key => <span key={key}><b>{p[key] ?? 0}g</b><span>{key}</span></span>)}
              </span>
              </button>
              <div className="food-preset-foot">
                <span className="food-preset-calories">{p.kcal} <small>kcal</small></span>
                {editMode ? <button onClick={() => removePreset(p.id)} aria-label={`Delete ${p.name}`} className="food-preset-delete press">
                  <X size={14} /> Delete
                </button> : (
                  <button
                    onClick={() => { closeCustomForm(); setPortionVal(''); setPortionFor(p) }}
                    aria-label={`Choose portion for ${p.name}`}
                    title={`Choose portion for ${p.name}`}
                    className="food-portion-btn press"><Scale size={15} strokeWidth={2.5} /><span>Portion</span></button>
                )}
              </div>
            </article>
          ))}
        </div>
        {filteredPresets.length === 0 && <p className="food-note food-plates-empty">No plates in {activeCategory.toLowerCase()} yet. Add a meal above and choose “Save as preset” to keep it here.</p>}
      </section>
      )}

      </div>
      </div>

      <aside className="duo-food-side">
      <div className="food-review">
      <section ref={journalRef} tabIndex={-1} className="food-logbook m-card" aria-label="Food journal">
        <div className="m-row">
          <h2><ClipboardList/>{isToday ? 'Today’s log' : 'Food log'}</h2>
          <button className="m-link copy-shortcut" onClick={()=>setCopy(date)}>Copy {isToday ? 'yesterday' : 'meals'}</button>
        </div>
        {entries.length === 0 ? (
          <p className="food-note">{canEdit ? 'No meals logged. Choose a plate above or use the meal logger.' : 'No food logged this day.'}</p>
        ) : (
          <div className="space-y-4">
            {journalGroups.map((group, index) => (
              <JournalEntry
                key={group.items.map(e => e.uid).join('-')}
                entry={group.entry}
                preset={presetByName.get(group.entry.name)}
                count={group.items.length}
                hideTime={index > 0 && journalGroups[index - 1].entry.time === group.entry.time}
                canRemove={canEdit}
                onEdit={() => setEntryEditor({ entry: group.entry, day: date })}
                onRemove={() => removeEntry(group.items.map(entry => entry.uid), date)}
              />
            ))}
            <button className="day-line day-blue" aria-pressed={complete} onClick={()=>toggleComplete(date)}>{complete && <Check/>}{complete ? 'Complete · Reopen day' : 'Mark day complete'}</button>
            <p className="food-note">{dayNote(entries, totals, remaining, isToday, targets.protein)}</p>
          </div>
        )}
      </section>
      {isToday && <WhoopBudgetFooter whoop={whoop} eaten={totals.kcal} protein={totals.protein} collapsible />}
      </div>
      </aside>
      {copy && active && createPortal(<Sheet open onClose={()=>setCopy(null)} title="Copy meals">
        <CopyMeals key={copy} day={copy} Plate={FoodPlate} onDone={afterCopy}/>
      </Sheet>, document.body)}
      {canEdit && showForm && form.editId && createPortal(
        <Sheet open onClose={closeCustomForm} title="Edit plate">
        <form className="food-entry-editor food-plate-sheet" onSubmit={event => { event.preventDefault(); submitCustom() }}>
          <label>Name
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
            placeholder="Food name" aria-label="Food name" className="field w-full rounded-2xl px-4 py-3 text-sm outline-none" />
          </label>
          <div className="food-editor-macros">
            {['kcal', 'protein', 'carbs', 'fat'].map(f => <label key={f}>{f === 'kcal' ? 'Calories' : `${f} (g)`}
              <input key={f} value={form[f]} onChange={e => setForm({ ...form, [f]: e.target.value })}
              placeholder={f} aria-label={f} type="number" min="0" step="any" inputMode="decimal"
                className="field rounded-2xl px-2 py-3 text-sm outline-none text-center mono" />
            </label>)}
          </div>
          <div className="food-categories">
            {CATEGORIES.map(cat => (
              <button key={cat} type="button" onClick={() => setForm({ ...form, category: cat })}
                className={`press mono text-[10px] tracking-[0.12em] uppercase font-semibold rounded-full px-3 py-1.5 flex-shrink-0 ${
                  form.category === cat ? 'acc-chip' : 'chip t2'
                }`}>
                {cat}
              </button>
            ))}
          </div>
          <button className="cash-action" type="submit">Save preset</button>
        </form>
        </Sheet>, document.body)}

      {canEdit && portionFor && createPortal(
        <Sheet open onClose={() => { setPortionFor(null); setPortionVal('') }} title="Choose portion">
        <div className="food-entry-editor food-plate-sheet food-portion-sheet">
          <div className="food-portion-head">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold t1">{portionFor.name}</p>
              <p className="mono text-[10px] t3 mt-0.5">{portionFor.kcal} kcal · {macroLine(portionFor)} · per plate</p>
            </div>
          </div>
          <div className="food-portion-chips">
            {PORTION_OPTIONS.map(f => (
              <button key={f} onClick={() => addPortion(portionFor, f)} className="food-portion-chip press" aria-label={`Add ${fracLabel(f)} portion`}>
                <span className="food-portion-chip-frac">{fracLabel(f)}</span>
                <span className="food-portion-chip-kcal">{Math.round(portionFor.kcal * f)}</span>
              </button>
            ))}
          </div>
          <label htmlFor="food-custom-portion">Custom portion multiplier</label>
          <div className="food-portion-custom">
            <input id="food-custom-portion" type="number" inputMode="decimal" step="0.1" min="0" value={portionVal}
              onChange={e => setPortionVal(e.target.value)} placeholder="e.g. 0.7"
              aria-label="Custom portion multiplier"
              onKeyDown={e => { if (e.key === 'Enter') addPortion(portionFor, parseFloat(portionVal)) }}
              className="field rounded-2xl px-4 py-3 text-sm outline-none mono flex-1" />
            <span className="mono text-[11px] t2 whitespace-nowrap">{parseFloat(portionVal) > 0 ? `${Math.round(portionFor.kcal * parseFloat(portionVal))} kcal` : '— kcal'}</span>
            <button onClick={() => addPortion(portionFor, parseFloat(portionVal))} disabled={!(parseFloat(portionVal) > 0)} className="food-portion-add press">Add</button>
          </div>
        </div>
        </Sheet>, document.body)}

      {entryEditor && <FoodEntryEditor key={entryEditor.entry.uid} entry={entryEditor.entry} day={entryEditor.day} onClose={() => setEntryEditor(null)} />}
    </div>
  )
}
