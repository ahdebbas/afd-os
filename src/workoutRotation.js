// Keep the existing storage IDs so confirmed Qatar and Beirut history stays attached.
export const gyms = [
  { id:'current', label:'Doha', flag:'🇶🇦', venue:'Home Gym' },
  { id:'beirut', label:'Beirut', flag:'🇱🇧', venue:'Heartcore Gym' },
]
export const gymLabel = id => gyms.find(g=>g.id===id)?.label ?? 'Unknown location'
export const knownGym = id => gyms.some(g=>g.id===id)
export const dayNames = ['Upper A', 'Lower', 'Upper B', 'Full Body']

// Prescription, Doha, then Beirut where equipment differs.
const rows = [
  [
    ['4×6–8', 'Smith Flat Bench Press', 'Plate-Loaded Chest Press'],
    ['3×8–10', 'Incline Dumbbell Press'],
    ['3×8–12', 'Seated Cable Row'],
    ['3×8–10', 'Seated Dumbbell Shoulder Press'],
    ['3×12–15', 'Dumbbell Lateral Raise', 'Cable Lateral Raise'],
    ['3×10–12', 'Cable Pushdown'],
    ['3×10–12', 'Cable Curl'],
  ],
  [
    ['4×6–8', 'Smith Squat', 'V-Squat'],
    ['3×8–10', 'Smith Hip Thrust', 'Barbell Hip Thrust'],
    ['3×10–12', 'Dumbbell Split Squat', 'Plate-Loaded Leg Press'],
    ['3×10–12', 'Seated Leg Curl'],
    ['3×12–15', 'Standing Cable Hip Abduction', 'Standing Abductor Machine'],
    ['3×12–15', 'Standing Dumbbell Calf Raise'],
  ],
  [
    ['4×6–8', 'Smith Incline Press', 'Incline Dumbbell Press'],
    ['3×8–10', 'Lat Pulldown'],
    ['3×8–10', 'Machine Chest Press'],
    ['3×8–12', 'Seated Cable Row'],
    ['3×12–15', 'Cable Rear-Delt Fly'],
    ['3×10–12', 'Overhead Cable Triceps Extension'],
    ['3×10–12', 'Cable Curl'],
    ['3×12–15', 'Cable Crunch', 'Machine Crunch'],
  ],
  [
    ['3×10–12', 'Smith Hip Thrust', 'Barbell Hip Thrust'],
    ['3×8–10', 'Dumbbell Romanian Deadlift'],
    ['2×12–15', 'Cable Kickback'],
    ['3×8–10', 'Machine Chest Press', 'Plate-Loaded Chest Press'],
    ['3×8–10', 'Lat Pulldown'],
    ['3×12–15', 'Dumbbell Lateral Raise', 'Cable Lateral Raise'],
    ['3×12–15', 'Cable Crunch', 'Machine Crunch'],
  ],
]

const alternatives = {
  'V-Squat': ['Goblet Squat'],
  'Standing Cable Hip Abduction': ['Side-Lying Leg Raise'],
  'Standing Abductor Machine': ['Side-Lying Leg Raise'],
  'Cable Kickback': ['Quadruped Kickback'],
  'Dumbbell Split Squat': ['Leg Press'],
}
export const nonOverheadLifts = new Set([
  ...rows.flatMap(day => day.flatMap(([, ...names]) => names)),
  ...Object.values(alternatives).flat(), 'Machine Hip Thrust',
].filter(name => !/shoulder press|overhead|pulldown/i.test(name)))

const references = {
  'V-Squat': 'Likely V-squat · IMG_0381',
  'Standing Abductor Machine': 'IMG_0379',
}
const unilateral = new Set(['Dumbbell Split Squat','Standing Cable Hip Abduction','Standing Abductor Machine',
  'Cable Kickback','Quadruped Kickback','Side-Lying Leg Raise','Cable Lateral Raise'])
const bodyweight = new Set(['Side-Lying Leg Raise','Quadruped Kickback'])
export const liftId = name => name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')
export const actualId = item => item.exerciseId || liftId(item.exercise ?? item.name)

function variation(name, sets, choices = [name]) {
  return {
    name, sets, exerciseId:liftId(name), perLeg:unilateral.has(name),
    alternatives:choices.filter(other => other !== name),
    reference:references[name],
    convention:bodyweight.has(name) ? 'Bodyweight' : /Dumbbell/.test(name) ? 'Per hand' : 'Total',
  }
}

export function hasDohaLegPress(sessions) {
  return sessions.some(s => s.programId === 'current' && (
    s.sets?.some(set => actualId(set) === 'leg-press' && !set.warmup && set.type !== 'warmup' && set.reps > 0 && set.kg > 0) ||
    Object.entries(s.weights ?? {}).some(([name, value]) => /^leg press( \(feet high\/wide\))?$/i.test(name) && value > 0)
  ))
}

export function rotationProgram(gym, sessions = []) {
  const legPress = gym === 'current' && hasDohaLegPress(sessions)
  return rows.map((day, idx) => ({
    name:dayNames[idx], rotationDay:idx,
    exercises:day.map(([sets, doha, beirut = doha]) => {
      const name = gym === 'beirut' ? beirut : doha
      const choices = [name, ...(alternatives[name] ?? [])]
      const exercise = variation(legPress && name === 'Dumbbell Split Squat' ? 'Leg Press' : name, sets, choices)
      if (name === 'Dumbbell Split Squat') exercise.autoLegPress = true
      return exercise
    }),
  }))
}

// Replaying a saved session has no effect. Old, unrelated splits have no day in this rotation.
export function nextRotationDay(sessions) {
  let latest
  for (const session of sessions) {
    const legacyDay = session.programId === 'current' && session.name === 'Lower A'
      ? 1 : dayNames.indexOf(session.name)
    const day = session.rotationDay ?? legacyDay
    if (!Number.isInteger(day) || !dayNames[day]) continue
    if (!latest || session.date > latest.date ||
        (session.date === latest.date && (session.endedAt ?? 0) > latest.endedAt)) {
      latest = { day, date:session.date, endedAt:session.endedAt ?? 0 }
    }
  }
  return latest ? (latest.day + 1) % dayNames.length : 0
}

export function withSubstitution(move, name) {
  if (move.slotId && name==='Machine Hip Thrust') return {
    ...variation(name,move.sets), slotId:move.slotId, familyId:'smith-hip-thrust', primary:'Glute maximus',
    secondary:'Hamstrings', rest:150, cue:'Pause at the top without arching your lower back.', convention:'Stack',
  }
  const choices = [move.name, ...(move.alternatives ?? [])]
  return { ...variation(name, move.sets, [...new Set(choices)]), rest:move.rest }
}

export function canConfirmMachine(gym, move) {
  return gym === 'beirut' && move.name === 'Barbell Hip Thrust'
}
