import { dayNames, liftId } from './workoutRotation.js'

const days = [
  [
    ["Incline Smith Press", "Incline Dumbbell Press", "4×6–10", "Upper chest", "Front delts, triceps"],
    ["Chest-Supported Dumbbell Row", "Seated Cable Row", "3×8–12", "Mid-back, lats", "Biceps, rear delts"],
    ["Dumbbell Lateral Raise", "Cable Lateral Raise", "3×12–20", "Lateral delts", "Upper traps"],
    ["Machine Chest Press", "Plate-Loaded Chest Press", "3×8–12", "Chest", "Front delts, triceps"],
    ["Cable Reverse Fly", "Reverse Pec Deck", "3×12–20", "Rear delts", "Upper back"],
    ["Cable Triceps Pushdown", "Cable Triceps Pushdown", "2×10–15", "Triceps", "None"],
    ["Cable Biceps Curl", "Cable Biceps Curl", "2×10–15", "Biceps", "Brachialis"],
  ],
  [
    ["Smith Squat", "Booty Builder V-Squat", "3×8–12", "Glute maximus, quadriceps", "Adductors"],
    ["Smith Hip Thrust", "Barbell Hip Thrust", "3×8–12", "Glute maximus", "Hamstrings"],
    ["Seated Leg Curl", "Seated Leg Curl", "3×10–15", "Hamstrings", "None"],
    ["Leg Extension", "Leg Extension", "2×10–15", "Quadriceps", "None"],
    ["Cable Hip Abduction", "Standing Hip Abductor Machine", "3×12–20", "Glute medius, glute minimus", "Upper glute maximus"],
    ["Standing Dumbbell Calf Raise", "Standing Dumbbell Calf Raise", "3×10–15", "Calves", "None"],
    ["Cable Crunch", "Machine Abdominal Crunch", "2×10–15", "Abdominals", "None"],
  ],
  [
    ["Incline Dumbbell Press", "Incline Dumbbell Press", "3×8–12", "Upper chest", "Front delts, triceps"],
    ["Lat Pulldown", "Lat Pulldown", "3×8–12", "Lats", "Biceps"],
    ["Cable Lateral Raise", "Dumbbell Lateral Raise", "4×12–20", "Lateral delts", "Upper traps"],
    ["Seated Cable Row", "Seated Cable Row", "3×8–12", "Mid-back, lats", "Biceps, rear delts"],
    ["Machine Chest Press", "Pec Deck Chest Fly", "2×10–15", "Chest", "Front delts"],
    ["Chest-Supported Reverse Fly", "Reverse Pec Deck", "3×12–20", "Rear delts", "Upper back"],
    ["Hammer Curl", "Hammer Curl", "2×10–15", "Brachialis, brachioradialis", "Biceps"],
    ["Cable Triceps Pushdown", "Cable Triceps Pushdown", "2×10–15", "Triceps", "None"],
  ],
  [
    ["Smith Hip Thrust", "Barbell Hip Thrust", "3×10–15", "Glute maximus", "Hamstrings"],
    ["Incline Smith Press", "Incline Dumbbell Press", "4×10–15", "Upper chest", "Front delts, triceps"],
    ["Supported Dumbbell Split Squat", "Supported Dumbbell Split Squat", "3×8–12", "Glute maximus, quadriceps", "Glute medius, adductors"],
    ["Lat Pulldown", "Lat Pulldown", "2×8–12", "Lats", "Biceps"],
    ["Seated Leg Curl", "Seated Leg Curl", "2×10–15", "Hamstrings", "None"],
    ["Dumbbell Lateral Raise", "Cable Lateral Raise", "3×12–20", "Lateral delts", "Upper traps"],
    ["Cable Hip Abduction", "Standing Hip Abductor Machine", "2×12–20", "Glute medius, glute minimus", "Upper glute maximus"],
    ["Cable Crunch", "Machine Abdominal Crunch", "2×10–15", "Abdominals", "None"],
  ],
]

const notes = {
  'Plate-Loaded Chest Press':'Yellow and black machine against the wall · IMG_0364 / IMG_0370',
  'Reverse Pec Deck':'Rear-delt setting on the fly machine. Avoid shrugging. Possible IMG_0368.',
  'Pec Deck Chest Fly':'Fly setting on the combination machine. Control the eccentric and avoid excessive stretch.',
  'Chest-Supported Reverse Fly':'Avoid shrugging.',
  'Supported Dumbbell Split Squat':'Use one hand for support. Complete both legs.',
  'Standing Hip Abductor Machine':'IMG_0379',
  'Booty Builder V-Squat':'Comfortable depth · likely IMG_0381',
  'Smith Squat':'Comfortable depth. Avoid feet-forward positioning.',
}
const cues = name => notes[name] || (/Incline/.test(name) ? 'Set bench near 30°.' :
  /Hip Thrust/.test(name) ? 'Pause at the top without arching your lower back.' :
  /Lateral Raise/.test(name) ? 'Control the raise and return.' : 'Use a controlled, pain-free range.')
export function movement(name) {
  const row = days.flat().find(([a,b])=>a===name || b===name)
  if (!row) return null
  const [, , ,primary,secondary] = row
  return {
    name, exerciseId:liftId(name), familyId:liftId(row[0]==='Machine Chest Press' ? name==='Pec Deck Chest Fly' ? name : 'Chest Press' : row[0]),
    primary, secondary, cue:cues(name),
    convention:/Plate-Loaded/.test(name) ? 'Per side' : /Dumbbell|Hammer Curl/.test(name) ? 'Per hand' :
      /Cable|Machine|Pec Deck|Leg Curl|Leg Extension|Pulldown/.test(name) ? 'Stack' : 'Total',
    perLeg:/Split Squat|Hip Abduct|Cable Lateral/.test(name),
    rest:/Press|Row|Squat|Thrust|Pulldown/.test(name) ? 150 : 90,
  }
}
export function hypertrophy(gym) {
  return days.map((rows,i)=>{
    const templateId = 'hypertrophy-v5-'+i
    return { templateId, templateVersion:5, rotationDay:i, name:dayNames[i],
      duration:i<2?'60–70 min':'65–75 min',
      focus:['Upper chest, chest thickness and shoulder width','Glute projection, thickness and lower body','Rounded shoulders, upper chest and V-taper','Glutes, upper chest and shoulders · lighter loads, higher reps'][i],
      exercises:rows.map(([a,b,sets],j)=>({
        ...movement(gym==='beirut'?b:a), sets, slotId:templateId+'-'+j,
      })) }
  })
}
