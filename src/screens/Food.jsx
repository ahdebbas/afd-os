import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Apple, Beef, ChevronDown, Coffee, Cookie, Drumstick, Egg, Fish, LoaderCircle, Milk, Salad, Sandwich, Scale, Upload, UtensilsCrossed, Wheat, Droplets, X, Plus, Pencil, ArrowUp, Check } from 'lucide-react'
import { useFood } from '../store'
import { TARGETS } from '../data'
import { SegBar, Label, Odometer, DayStrip, Sheet } from '../ui'
import { dateKey, isDateKey, todayKey } from '../dates'
import { revealScreenSection, usePersistentState } from '../hooks'
import { combineItems, prepareFoodPhoto, requestFoodImageAnalysis, requestFoodTextAnalysis } from '../nl'
import { useOs } from '../os'
import { fetchWhoopCalories, WHOOP_POLL_MS } from '../whoop'
import { WhoopBudgetFooter } from '../whoopInsights'
import { FoodEntryEditor, FoodUndo, RecentMeals } from '../FoodActions'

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

const TREND_MACROS = [
  { key: 'protein', label: 'P', color: 'var(--fuel-protein)', kcalPerG: 4 },
  { key: 'carbs', label: 'C', color: 'var(--fuel-carbs)', kcalPerG: 4 },
  { key: 'fat', label: 'F', color: 'var(--fuel-fat)', kcalPerG: 9 },
]

function FoodPlate({ preset, large = false }) {
  const tone = FOOD_CATEGORY_MAP[foodCategory(preset)].color
  return (
    <div className={`food-plate ${large ? 'food-plate-lg' : ''}`} style={{ '--plate-tone': tone }} aria-hidden="true">
      <span className="food-plate-glow" />
      <span className="food-plate-dish"><FoodIcon item={preset} size={large ? 22 : 20} /></span>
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

function macroPhrase(entry) {
  const protein = entry.protein || 0
  const carbs = entry.carbs || 0
  const fat = entry.fat || 0
  if (protein >= 45) return 'protein anchor'
  if (carbs >= 25 && fat <= 10) return 'clean carb lift'
  if (fat >= 18) return 'rich and filling'
  if (entry.kcal <= 120) return 'small bite'
  return 'balanced add'
}

function dayNote(entries, totals, remaining, isToday, proteinTarget) {
  if (!entries.length) return isToday ? 'Start with one tap. Keep it honest and light.' : 'No meals were logged on this day.'
  if (remaining < 0) return `Over target by ${Math.abs(remaining).toLocaleString()} kcal. Keep the rest of the day simple.`
  if (totals.protein >= proteinTarget) return 'Protein is covered. The remaining calories are optional, not a chase.'
  return `${Math.max(0, Math.round(proteinTarget - totals.protein))}g protein still open. Pick the next thing with purpose.`
}

function JournalEntry({ entry, preset, canRemove, onRemove, onEdit, count = 1, hideTime = false }) {
  return (
    <article className="food-journal-entry">
      <FoodPlate preset={preset || entry} />
      <div className="food-journal-content min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold t1 leading-tight truncate">{entry.name}{entry.portion && entry.portion !== 1 ? ` · ${fracLabel(entry.portion)}` : ''}{count > 1 ? ` ×${count}` : ''}</h3>
            <p className="text-[11px] t3 mt-0.5 truncate">{macroPhrase(entry)}{hideTime ? '' : ` · ${entry.time || 'logged'}`}</p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[13px] font-bold t1">{entry.kcal * count}</div>
            <div className="text-[9px] t3 uppercase tracking-[0.12em]">cal</div>
          </div>
        </div>
        <div className="mono text-[10px] t3 mt-2">{count > 1 ? macroLine({ protein: (entry.protein || 0) * count, carbs: (entry.carbs || 0) * count, fat: (entry.fat || 0) * count }) : macroLine(entry)}</div>
      </div>
      {canRemove && <div className="food-journal-actions flex items-center gap-1">
          <button onClick={onEdit} title={`Edit ${entry.name}`} aria-label={`Edit ${entry.name}`} className="food-delete press"><Pencil size={15} /></button>
          <button onClick={onRemove} aria-label={`Remove ${entry.name}${count > 1 ? ' group' : ''}`} className="food-delete press">
            <X size={12} strokeWidth={2.6} />
          </button>
        </div>}
    </article>
  )
}

/** Last 7 days of fuel: stacked macro bars vs target, streak, averages. Built from the existing log. */
function History({ logs }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    const key = dateKey(d)
    const day = (logs[key] || []).reduce(
      (a, e) => ({ kcal: a.kcal + e.kcal, protein: a.protein + (e.protein || 0), carbs: a.carbs + (e.carbs || 0), fat: a.fat + (e.fat || 0) }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    )
    return { key, ...day, label: d.toLocaleDateString('en-US', { weekday: 'narrow' }), isToday: i === 6 }
  })
  const tracked = days.filter(d => d.kcal > 0)
  const avgOf = k => (tracked.length ? Math.round(tracked.reduce((a, d) => a + d[k], 0) / tracked.length) : 0)
  const avgKcal = avgOf('kcal')

  let streak = 0
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i]
    if (d.kcal > 0 && d.kcal <= TARGETS.kcal) streak++
    else if (d.isToday && d.kcal === 0) continue // today not logged yet doesn't break it
    else break
  }

  return (
    <section className="panel p-6 food-history" aria-label="7-day nutrition trend">
      <div className="food-trend-heading flex items-center justify-between mb-4">
        <Label>Trend · 7 days</Label>
        <span className="mono text-[10px] t3">
          {streak > 0 && <span className="acc">{streak}d on target · </span>}
          avg {avgKcal ? avgKcal.toLocaleString() : '—'}
        </span>
      </div>

      {tracked.length === 0 ? <p className="food-note">Your weekly trend starts with your first logged meal.</p> : <div className="flex items-end justify-between gap-2 h-24" aria-hidden="true">
        {days.map(d => {
          const macroKcal = TREND_MACROS.map(m => d[m.key] * m.kcalPerG)
          const macroSum = macroKcal.reduce((a, v) => a + v, 0)
          const over = d.kcal > TARGETS.kcal
          return (
            <div key={d.key} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
              <div className="hbar w-full overflow-hidden flex flex-col-reverse" style={{
                height: `${Math.max(d.kcal > 0 ? 8 : 3, Math.min(100, (d.kcal / TARGETS.kcal) * 100))}%`,
                background: 'var(--track)',
                opacity: d.isToday || over ? 1 : 0.65,
                boxShadow: d.isToday && d.kcal > 0 ? '0 0 8px var(--acc)' : 'none',
              }}>
                {d.kcal > 0 && TREND_MACROS.map((m, i) => (
                  <div key={m.key} style={{ height: `${(macroKcal[i] / Math.max(d.kcal, macroSum)) * 100}%`, background: m.color }} />
                ))}
              </div>
              <span className={`mono text-[9px] ${over ? 'down' : d.isToday ? 'acc' : 't3'}`}>{d.label}</span>
            </div>
          )
        })}
      </div>}

      <div className="food-trend-legend mt-4 pt-4 hairline-t flex items-center justify-between">
        {TREND_MACROS.map(m => (
          <span key={m.key} className="mono text-[10px] t3 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-[2px]" style={{ background: m.color }} aria-hidden="true" />
            {m.label} avg <span className="t1 font-semibold">{avgOf(m.key)}g</span>
          </span>
        ))}
      </div>
    </section>
  )
}


export default function Food() {
  const { presets, logs, targets, addEntry, removeEntry, addPreset, removePreset, updatePreset } = useFood()
  const os = useOs()
  // Persisted so a reload mid-session resumes on the same day.
  const [date, setDate] = usePersistentState('afd-food-day', todayKey(), isDateKey)
  const isToday = date === todayKey()
  const canEdit = date <= todayKey()
  const [entryEditor, setEntryEditor] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const composerRef = useRef(null)

  useEffect(() => {
    let frame
    const onOpen = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => revealScreenSection(composerRef.current))
    }
    window.addEventListener('afd-open-food', onOpen)
    return () => { window.removeEventListener('afd-open-food', onOpen); cancelAnimationFrame(frame) }
  }, [])

  // WHOOP: calories burned for the current cycle. Pulled once on mount (today only).
  const [whoop, setWhoop] = useState(null)
  useEffect(() => {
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
  }, [])

  // Selected-day view, derived from the log. Editing (add/remove) only applies to today.
  const entries = logs[date] || []
  const totals = entries.reduce(
    (a, e) => ({ kcal: a.kcal + e.kcal, protein: a.protein + (e.protein || 0), carbs: a.carbs + (e.carbs || 0), fat: a.fat + (e.fat || 0) }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  )
  const remaining = TARGETS.kcal - totals.kcal
  const progress = Math.min(1, totals.kcal / TARGETS.kcal)

  const dayStatus = key => {
    if (key === todayKey()) return 'today'
    const day = logs[key]
    if (!day || day.length === 0) return 'empty'
    const k = day.reduce((a, e) => a + e.kcal, 0)
    return k > 0 && k <= TARGETS.kcal ? 'win' : 'miss'
  }

  const dayLabel = isToday ? 'Today' : (() => {
    const d = new Date(date + 'T00:00:00')
    return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`
  })()

  // Comparative one-liner under the gauge: real number + the next action.
  const insight = (() => {
    if (totals.kcal === 0) return isToday ? 'Nothing logged yet — tap a preset to start' : 'No food logged this day'
    if (remaining < 0) return `${Math.abs(remaining).toLocaleString()} kcal over target`
    const pLeft = Math.max(0, Math.round(targets.protein - totals.protein))
    return pLeft > 0
      ? `${remaining.toLocaleString()} kcal left · ${pLeft}g protein to go`
      : `${remaining.toLocaleString()} kcal left · protein hit ✓`
  })()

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

  const runFoodAnalysis = async getItems => {
    cancelFoodAnalysis()
    const id = analysisRequestRef.current.id + 1
    const controller = new AbortController()
    analysisRequestRef.current = { id, controller }
    setEditMode(false)
    setPortionFor(null)
    setForm(blankForm)
    setShowForm(true)
    setAnalysisStatus('loading')

    try {
      const meal = combineItems(await getItems(controller.signal))
      if (analysisRequestRef.current.id !== id) return false
      setForm({
        ...blankForm,
        name: meal.name,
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
      fat: String(p.fat ?? ''), category: p.category || 'Meals', save: false, editId: p.id })
    setShowForm(true)
    setEditMode(false)
  }

  const CATEGORIES = ['Breakfast', 'Snacks', 'Meals', 'Build', 'Drinks']
  const filteredPresets = presets.filter(p => p.category === activeCategory)

  const macros = [
    { Icon: Beef, label: 'Protein', val: totals.protein, target: targets.protein, color: 'var(--fuel-protein)' },
    { Icon: Wheat, label: 'Carbs', val: totals.carbs, target: TARGETS.carbs, color: 'var(--fuel-carbs)' },
    { Icon: Droplets, label: 'Fat', val: totals.fat, target: TARGETS.fat, color: 'var(--fuel-fat)' },
  ]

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
      <details className="food-day-picker food-date-disclosure" aria-label="Food calendar">
        <summary><span>{dayLabel}</span><small>{entries.length} {entries.length === 1 ? 'entry' : 'entries'}</small><ChevronDown size={16} aria-hidden="true" /></summary>
        <DayStrip value={date} onChange={value => { closeCustomForm(); setPortionFor(null); setEntryEditor(null); setDate(value) }} status={dayStatus} />
      </details>

      <div className="food-workspace">
      <FoodUndo />
        <section className="food-entry-panel" ref={composerRef} tabIndex={-1} aria-labelledby={canEdit ? 'food-entry-title' : undefined}>
          {canEdit && <>
          <div className="food-entry-head">
            <div>
              <h2 id="food-entry-title">Log a meal</h2>
              <p className="food-entry-hint">Describe it, use a photo, or enter macros.</p>
            </div>
            <button type="button" onClick={() => photoLibraryInputRef.current?.click()} disabled={analysisStatus === 'loading'}
              className="food-entry-upload press" aria-label="Upload a food photo" title="Upload a food photo">
              <Upload size={14} /> <span>Photo</span>
            </button>
          </div>
          <div className="food-composer">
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
          </>}
          <section className="food-hero" aria-label="Nutrition summary">
            <div className="food-fuel-body">
              <div className="food-fuel-energy">
                <h2 className="food-fuel-kicker">Nutrition</h2>
                <div className={`food-energy-line${remaining < 0 ? ' down' : ''}`}>
                  {entries.length ? <Odometer value={Math.abs(remaining)} className="display food-fuel-kcal" /> : null}
                  <span className="food-fuel-label">{entries.length ? `kcal ${remaining < 0 ? 'over' : 'left'}` : 'No meals logged'}</span>
                </div>
                <p className="food-fuel-intake">{entries.length ? `${totals.kcal.toLocaleString()} / ${TARGETS.kcal.toLocaleString()} kcal logged` : `Target: ${TARGETS.kcal.toLocaleString()} kcal`}</p>
                <div className="food-fuel-track" role="progressbar" aria-label="Calorie target progress"
                  aria-valuenow={entries.length ? Math.round(progress * 100) : undefined} aria-valuemin={0} aria-valuemax={100}
                  aria-valuetext={!entries.length ? 'No meals logged' : undefined}>
                  <SegBar pct={progress} color={remaining < 0 ? 'var(--down)' : 'var(--fuel-protein)'} cells={20} />
                </div>
              </div>
              <div className="food-fuel-macros">
                {macros.map(({ Icon, label, val, target, color }) => (
                  <div key={label} className="food-fuel-macro">
                    <div className="food-fuel-macro-top">
                      <span className="food-fuel-macro-id" style={{ color }}><Icon size={15} strokeWidth={2.35} aria-hidden="true" /><span>{label}</span></span>
                      <span className="food-fuel-macro-value">{entries.length ? Math.round(val) : '\u2014'}/{target}g</span>
                    </div>
                    <SegBar pct={val / target} color={color} cells={10} />
                  </div>
                ))}
              </div>
            </div>
            {isToday && <WhoopBudgetFooter whoop={whoop} eaten={totals.kcal} protein={totals.protein} collapsible />}
          </section>
        </section>

      {canEdit && (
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

      <div className="food-review">
      <section className="food-logbook" aria-label="Food journal">
        <div className="food-journal-head px-1 mb-3">
          <Label>Journal · {entries.length}</Label>
          {entries.length > 0 && <span className="mono text-[10px] t3">{insight}</span>}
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
            <p className="food-note">{dayNote(entries, totals, remaining, isToday, targets.protein)}</p>
          </div>
        )}
      </section>
      <History logs={logs} />
      </div>
      </div>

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
