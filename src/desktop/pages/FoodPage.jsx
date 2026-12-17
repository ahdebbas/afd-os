import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, X, Search, Pencil } from 'lucide-react'
import { FoodEntryEditor, FoodUndo, RecentMeals } from '../../FoodActions'
import { useFood } from '../../store'
import { usePersistentState } from '../../hooks'
import { dateKey, isDateKey, todayKey } from '../../dates'
import { TARGETS } from '../../data'
import { Card, Ring, Meter, NumberFlow, Segmented, DataTable, Button, IconButton } from '../primitives'

const CATEGORIES = ['Breakfast', 'Snacks', 'Meals', 'Build', 'Drinks']
const BLANK = { name: '', kcal: '', protein: '', carbs: '', fat: '', category: 'Meals', save: false }

function MacroRow({ label, val, target, color }) {
  return (
    <div className="grid grid-cols-[62px_minmax(0,1fr)_74px] items-center gap-3">
      <span className="text-[12px] d-t2">{label}</span>
      <Meter pct={target ? val / target : 0} color={color} />
      <span className="text-[12px] d-t3 d-num text-right">{Math.round(val)}<span className="d-t3">/{target}g</span></span>
    </div>
  )
}

export default function FoodPage() {
  const { presets, logs, targets, addEntry, removeEntry, addPreset } = useFood()
  const [date, setDate] = usePersistentState('afd-food-day', todayKey(), isDateKey)
  const [category, setCategory] = useState(CATEGORIES[0])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(BLANK)
  const [editor, setEditor] = useState(null)

  const isToday = date === todayKey()
  const dayLabel = isToday ? 'Today' : new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  const entries = logs[date] || []
  const totals = entries.reduce(
    (a, e) => ({ kcal: a.kcal + e.kcal, protein: a.protein + (e.protein || 0), carbs: a.carbs + (e.carbs || 0), fat: a.fat + (e.fat || 0) }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 })
  const remaining = TARGETS.kcal - totals.kcal

  const shiftWeek = n => {
    const d = new Date(date + 'T00:00:00')
    d.setDate(d.getDate() + n * 7)
    const k = dateKey(d)
    setDate(k > todayKey() ? todayKey() : k)
  }
  const weekStart = (() => { const d = new Date(date + 'T00:00:00'); d.setDate(d.getDate() - d.getDay()); return d })()
  const weekDays = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d })
  const curWeekStart = (() => { const d = new Date(todayKey() + 'T00:00:00'); d.setDate(d.getDate() - d.getDay()); return d })()
  const canForward = weekStart.getTime() < curWeekStart.getTime()

  const filtered = presets.filter(p => {
    const q = search.trim().toLowerCase()
    if (q) return p.name.toLowerCase().includes(q)
    return p.category === category
  })

  const submit = () => {
    if (!form.kcal) return
    const item = { name: form.name || 'Custom', kcal: +form.kcal || 0, protein: +form.protein || 0, carbs: +form.carbs || 0, fat: +form.fat || 0, category: form.category }
    if (addEntry({ ...item, emoji: '🍽️' }, date) === false) return
    if (form.save) addPreset({ ...item, emoji: '🍽️' })
    setForm(BLANK)
  }

  const presetCols = [
    { key: 'name', label: 'Preset', render: p => <span className="font-medium d-t1">{p.name}</span> },
    { key: 'kcal', label: 'Kcal', align: 'right', render: p => <span className="d-num d-t1">{p.kcal}</span> },
    { key: 'macros', label: 'P / C / F', align: 'right', render: p => <span className="d-num d-t3">{p.protein ?? 0} · {p.carbs ?? 0} · {p.fat ?? 0}</span> },
    { key: 'add', label: '', align: 'right', width: 44, render: () => <Plus size={14} className="d-accent inline" /> },
  ]

  const logCols = [
    { key: 'time', label: 'Time', width: 64, render: e => <span className="d-num d-t3 text-[12px]">{e.time}</span> },
    { key: 'name', label: 'Item', render: e => <span className="d-t1">{e.name}</span> },
    { key: 'kcal', label: 'Kcal', align: 'right', render: e => <span className="d-num d-t1">{e.kcal}</span> },
    { key: 'edit', label: '', width: 40, render: entry => <IconButton icon={Pencil} title={`Edit ${entry.name}`} aria-label={`Edit ${entry.name}`} onClick={() => setEditor({ entry, day: date })} /> },
    { key: 'rm', label: '', align: 'right', width: 40, render: e => (
      <button onClick={ev => { ev.stopPropagation(); removeEntry(e.uid, date) }} aria-label={`Remove ${e.name}`} className="d-icon-btn" style={{ width: 26, height: 26 }}><X size={13} /></button>
    ) },
  ]

  return (
    <div className="d-enter space-y-4">
      <FoodUndo />
      <div className="d-food-workspace">
        <div className="d-food-entry space-y-4">
          <Card title="Log a meal" className="d-food-composer">
            <form className="space-y-2.5" onSubmit={event => { event.preventDefault(); submit() }}>
              <p className="text-[13px] d-t2">Log to {dayLabel.toLowerCase()}.</p>
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Meal name" aria-label="Meal name" className="d-input" />
              <div className="grid grid-cols-4 gap-2">
                {['kcal', 'protein', 'carbs', 'fat'].map(f => (
                  <input key={f} value={form[f]} onChange={e => setForm({ ...form, [f]: e.target.value })} aria-label={f}
                    placeholder={f === 'kcal' ? 'kcal' : f[0].toUpperCase()} type="number" step="any" inputMode="decimal" className="d-input text-center !px-1" />
                ))}
              </div>
              {['kcal', 'protein', 'carbs', 'fat'].some(key => Number(form[key]) < 0) && <p role="alert" className="text-[12px] d-down">Nutrition values must be zero or greater.</p>}
              <Segmented options={CATEGORIES.map(c => ({ value: c, label: c }))} value={form.category} onChange={c => setForm({ ...form, category: c })} />
              <label className="flex items-center gap-2 text-[13px] d-t2 cursor-pointer select-none">
                <input type="checkbox" checked={form.save} onChange={e => setForm({ ...form, save: e.target.checked })} style={{ accentColor: 'var(--d-accent)' }} />
                Save as preset
              </label>
              <Button type="submit" variant="primary" className="w-full" disabled={!form.kcal}>
                <Plus size={15} strokeWidth={2.4} /> Log meal
              </Button>
            </form>
          </Card>
          <RecentMeals day={date} />
        </div>
        <div className="d-food-context space-y-4">
        <Card title="Nutrition"
          actions={<span className="text-[12px] d-t3 d-num">{entries.length} {entries.length === 1 ? 'entry' : 'entries'}</span>}>
          {entries.length ? <div className="flex items-center gap-4">
            <Ring pct={totals.kcal / TARGETS.kcal} size={80} stroke={7} color={remaining < 0 ? 'var(--d-down)' : 'var(--d-accent)'}>
              <div className="px-1">
                <NumberFlow value={Math.abs(remaining)} className="text-[22px] font-semibold d-t1 leading-none" />
                <div className="text-[10px] d-t3 mt-1">{remaining >= 0 ? 'kcal left' : 'over'}</div>
              </div>
            </Ring>
            <div className="flex-1 min-w-0 space-y-2.5">
              <MacroRow label="Protein" val={totals.protein} target={targets.protein} color="var(--d-accent)" />
              <MacroRow label="Carbs" val={totals.carbs} target={TARGETS.carbs} color="var(--d-warn)" />
              <MacroRow label="Fat" val={totals.fat} target={TARGETS.fat} color="var(--d-up)" />
              <div className="text-[11px] d-t3 d-num pt-1">{Math.round(totals.kcal).toLocaleString()} / {TARGETS.kcal.toLocaleString()} kcal logged</div>
            </div>
          </div> : <p className="text-[13px] d-t2">No meals logged {isToday ? 'today' : `for ${dayLabel}`}. Target: {TARGETS.kcal.toLocaleString()} kcal.</p>}
        </Card>

        <Card title={`Calendar: ${dayLabel}`}
          actions={!isToday && <Button size="sm" variant="ghost" onClick={() => setDate(todayKey())}>Today</Button>}>
          <div className="flex items-center gap-2">
            <IconButton icon={ChevronLeft} onClick={() => shiftWeek(-1)} aria-label="Previous week" />
            <div className="d-week-strip flex-1">
              {weekDays.map(d => {
                const key = dateKey(d)
                const sel = key === date
                const isFuture = key > todayKey()
                const isToday2 = key === todayKey()
                const wd = d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()
                return (
                  <button key={key} disabled={isFuture} onClick={() => setDate(key)}
                    className={`d-week-day ${sel ? 'd-week-day-active' : ''} ${isToday2 ? 'd-week-day-today' : ''} ${isFuture ? 'd-week-day-disabled' : ''}`}>
                    <span className="d-week-num">{d.getDate()}</span>
                    <span className="d-week-wd">{wd}</span>
                  </button>
                )
              })}
            </div>
            <IconButton icon={ChevronRight} onClick={() => canForward && shiftWeek(1)} aria-label="Next week" disabled={!canForward} style={{ opacity: canForward ? 1 : 0.35 }} />
          </div>
        </Card>
        </div>
        <div className="d-food-library space-y-4">
          {/* Presets */}
          <Card title="Plates" bodyClass="!p-0"
            actions={
              <div className="flex items-center gap-2">
                <div className="d-input flex items-center gap-2 w-[180px]" style={{ height: 30 }}>
                  <Search size={13} className="d-t3" />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search" className="flex-1 bg-transparent outline-none text-[13px] d-t1" />
                </div>
              </div>
            }>
            <div className="px-4 py-3 d-divider" style={{ borderTop: 'none', borderBottom: '1px solid var(--d-border)' }}>
              <Segmented options={CATEGORIES.map(c => ({ value: c, label: c }))} value={category} onChange={setCategory} />
            </div>
            {filtered.length === 0
              ? <p className="text-[13px] d-t3 p-4">No presets here.</p>
              : <DataTable columns={presetCols} rows={filtered} getRowKey={p => p.id} onRowClick={p => addEntry(p, date)} />}
          </Card>

          <Card title="Journal" bodyClass="!p-0">
            {entries.length === 0
              ? <p className="text-[13px] d-t3 p-4">Nothing logged.</p>
              : <DataTable columns={logCols} rows={entries} getRowKey={e => e.uid} />}
          </Card>
        </div>

      </div>
      {editor && <FoodEntryEditor key={editor.entry.uid} entry={editor.entry} day={editor.day} onClose={() => setEditor(null)} />}
    </div>
  )
}
