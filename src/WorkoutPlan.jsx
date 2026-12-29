import { movement } from './hypertrophy'
import { useState } from 'react'
import { CheckCircle2, Circle, MapPin } from 'lucide-react'
import { decimal, defaultConvention, groupFor, prescription } from './workoutSession'
import { Line, Switch } from './WorkoutKit'
import { liftId } from './workoutRotation'
import { FITNESS } from './data'

export function StationForm({ exercise, locked, save, template, others = [] }) {
  const [photo,setPhoto] = useState(exercise.photo)
  const attach = async event => {
    const file = event.target.files[0]
    if (!file) return
    try {
      const image = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const scale = Math.min(1,480/Math.max(image.width,image.height))
      canvas.width = image.width*scale
      canvas.height = image.height*scale
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
      image.close()
      setPhoto(canvas.toDataURL('image/jpeg',0.7))
    } catch { warn('Choose a readable image.') }
  }
  const [error, warn] = useState('')
  const [name, setName] = useState(exercise.name ?? '')
  const [station, setStation] = useState(exercise.station ?? '')
  const [convention, setConvention] = useState(exercise.convention ?? defaultConvention(name))
  const original = prescription(exercise)
  const changed = name.trim() !== exercise.name || station.trim() !== (exercise.station ?? '') || convention !== (exercise.convention ?? defaultConvention(name))
  const submit = event => {
    event.preventDefault()
    const data = new FormData(event.target)
    if (!name.trim()) return warn('Enter the exercise name.')
    if (others.some(e => liftId(e.name) === liftId(name))) return warn('This exercise already appears in this workout.')
    const increment = decimal(data.get('increment'))
    if (!(increment > 0 && increment <= 100)) return warn('Enter a load step from 0.01 to 100 kg.')
    const next = { ...exercise, stepKnown:true, station:station.trim(), convention, increment, name:name.trim(), group:exercise.group ?? groupFor(name) }
    if (changed) next.plannedKg = null
    if (template) {
      const min = decimal(data.get('min')), max = decimal(data.get('max')), rest = decimal(data.get('rest'))
      const count = decimal(data.get('sets'))
      if (!Number.isInteger(rest) || rest < 0 || rest > 3600) return warn('Choose 0–3600 seconds of rest.')
      if (![count,min,max].every(Number.isInteger) || count < 1 || count > 30 || min < 1 || max < min || max > 500)
        return warn('Use 1–30 sets and whole rep targets from 1 to 500. Check the order of the range.')
      const planned = data.get('load').trim()
      if (planned && !(decimal(planned) >= 0 && decimal(planned) <= 2000)) return warn('Enter a load in kg or leave it blank.')
      next.slotId ??= crypto.randomUUID()
      next.photo = photo
      next.notes = data.get('notes')
      next.unavailable = data.has('unavailable')
      next.exerciseId = liftId(name)
      delete next.autoLegPress
      if (name.trim() !== exercise.name) {
        const known = movement(name.trim())
        Object.assign(next, {primary:data.get('group') || groupFor(name),secondary:'None',familyId:next.exerciseId,cue:null}, known)
        next.convention = convention
        delete next.reference
        delete next.alternatives
      }
      next.sets = count+'×'+min+(min !== max ? '–'+max : '')
      next.rest = rest
      next.plannedKg = planned ? decimal(planned) : null
      next.group = data.get('group') || groupFor(name)
      next.perLeg = data.has('perLeg')
      if (!movement(next.name)) {
        next.primary = data.get('primary')?.trim() || next.group
        next.secondary = data.get('secondary')?.trim() || 'None'
      }
    }
    save(next)
  }
  return <form className="ft-form" onSubmit={submit}>
    {template ? <label>Exercise<input required maxLength={90} value={name} onChange={event => {
      const value = event.target.value
      setName(value)
      setConvention(movement(value)?.convention ?? defaultConvention(value))
      setStation('')
      setPhoto(null)
    }} /></label> : <h2>{name}</h2>}
    {template && <>
      {!original && exercise.sets && <p className="ft-note">Original target · {exercise.sets}. Review the numbers below to convert it to sets.</p>}
      <div className="ft-pair">
        {[['sets','Working sets',original?.count],['rest','Rest in seconds',exercise.rest ?? 90],['min','Min reps',original?.min],['max','Max reps',original?.max]].map(([key,label,value]) =>
          <label key={key}>{label}<input required inputMode="numeric" name={key} defaultValue={value}/></label>)}
      </div>
      <label className="ft-inline"><input type="checkbox" name="perLeg" defaultChecked={!!exercise.perLeg}/>Per side</label>
      <label>Primary muscle group<select name="group" defaultValue={exercise.group ?? (name ? groupFor(name) : '')}>
        <option value="">Use exercise name</option>
        {['Chest','Back','Legs','Shoulders','Arms','Core','Other'].map(item => <option key={item}>{item}</option>)}
      </select></label>
    </>}
    {template && <>
      {!movement(name) && <>
        <label>Primary muscles<input name="primary" defaultValue={exercise.primary}/></label>
        <label>Secondary muscles<input name="secondary" defaultValue={exercise.secondary}/></label>
      </>}
      <label>Technique notes<input name="notes" maxLength={350} defaultValue={exercise.notes}/></label>
      <label className="ft-inline"><input type="checkbox" name="unavailable" defaultChecked={exercise.unavailable}/>Equipment unavailable</label>
      <label>Private equipment photo<input type="file" accept="image/*" onChange={attach}/></label>
      {photo && <><img src={photo} width="160" alt="Station"/><button type="button" onClick={()=>setPhoto(null)}>Remove photo</button></>}
    </>}
    <label>Station and setup<input value={station} maxLength={64} placeholder="e.g. Station 2 · Seat 4" disabled={locked} onChange={e => setStation(e.target.value)}/></label>
    <div className="ft-pair">
      <label>Load convention<select value={convention} disabled={locked} onChange={e => setConvention(e.target.value)}>
        {['Total', 'Per hand', 'Stack', 'Per side', 'Bodyweight'].map(option => <option key={option}>{option}</option>)}
      </select></label>
      <label>Step in kg<input name="increment" required inputMode="decimal" defaultValue={exercise.increment ?? 2.5}/></label>
    </div>
    {template && <label>Planned kg · optional<input key={changed ? 'clear' : 'plan'} inputMode="decimal" name="load" defaultValue={changed ? '' : exercise.plannedKg ?? ''}/></label>}
    <p className="ft-note">{locked ? 'Logged sets keep their station and load convention.' :
      'Records compare the same gym, exercise, setup and load convention.'}
      {template && ' Changes apply to future sessions.'}</p>
    {error && <p role="alert">{error}</p>}
    <button className="ft-primary" type="submit">{template ? 'Save template' : 'Use this setup'}</button>
  </form>
}

export function MovementSettings({ gym, preferences, patch, moves, done }) {
  const { excluded = [] } = preferences
  return <>
    <Line icon={MapPin} title={gym} sub="Preferences apply to this gym"/>
    <Switch label="Exclude overhead movements" value={preferences.noOverhead} onChange={noOverhead => patch({ noOverhead })}/>
    <Switch label="Prefer machines for swaps" value={preferences.machines} onChange={machines => patch({ machines })}/>
    <Switch label="Automatic rest" value={preferences.autoRest !== false} onChange={autoRest => patch({ autoRest })}/>
    <Switch label="Vibrate on log if supported" value={preferences.haptics !== false} onChange={haptics => patch({ haptics })}/>
    <p className="ft-note">Review equipment before swapping. When overhead movements are excluded, only reviewed non-overhead exercises remain available.</p>
    {FITNESS.injuries.map(([part,note]) => <p key={part}>{part} · {note}</p>)}
    <details><summary>Exclude individual movements ({excluded.length})</summary>
      {moves.map(e => {
        const blocked = excluded.includes(e.name)
        return <Line key={e.name} icon={blocked ? Circle : CheckCircle2} title={e.name} value={blocked ? 'Excluded' : 'Allowed'}
          onClick={() => patch({ excluded: blocked ? excluded.filter(name => name !== e.name) : [...excluded,e.name] })}/>
      })}
    </details>
    <button className="ft-primary" onClick={done}>Done</button>
  </>
}
