import { MapPin } from 'lucide-react'

// More specific variations precede their broader movement families.
const cues = [
  [/reverse pec deck|reverse fly|rear[- ]delt/i, 'Rear delts', 'Face the pad. Sweep your arms out with a soft bend in your elbows.'],
  [/pec deck/i, 'Chest', 'Set the handles at chest height. Keep your back on the pad as you bring your arms together.'],
  [/low-to-high/i, 'Chest', 'Start with low pulleys. Bring your hands up and together in a smooth arc.'],
  [/chest fly|cable fly/i, 'Chest', 'Keep a slight bend in your elbows as you draw the handles together.'],
  [/incline/i, 'Chest', 'Keep your feet planted. Lower toward your upper chest with wrists over elbows.'],
  [/chest press|bench press/i, 'Chest', 'Line up at mid-chest. Keep wrists over elbows as you press.'],
  [/chest-supported (dumbbell )?row/i, 'Upper back', 'Keep your chest on the pad. Draw your elbows back without lifting your torso.'],
  [/row\b/i, 'Upper back', 'Sit tall. Draw the handle toward your ribs without rocking back.'],
  [/pulldown|pull-ups/i, 'Lats', 'Drive your elbows toward your sides. Control the return without swinging.'],
  [/shoulder press/i, 'Shoulders', 'Start with wrists above elbows. Keep your ribs steady as you press.'],
  [/lateral raise/i, 'Shoulders', 'Lead with your elbows. Keep the torso still and lower slowly.'],
  [/pushdown/i, 'Triceps', 'Keep elbows near your sides. Straighten your arms without leaning forward.'],
  [/triceps extension/i, 'Triceps', 'Keep upper arms steady as you straighten your elbows.'],
  [/preacher/i, 'Biceps', 'Keep your upper arms on the pad. Lower the handle slowly.'],
  [/hammer curl|biceps curl|cable curl/i, 'Biceps', 'Keep your elbows beside your ribs and curl without swinging.'],
  [/reverse crunch/i, 'Abs', 'Curl your pelvis toward your ribs. Lower slowly without swinging your legs.'],
  [/crunch/i, 'Abs', 'Bring ribs toward hips. Keep the movement controlled on the way back.'],
  [/deadlift/i, 'Hamstrings', 'Soften your knees. Push your hips back and keep the load close to your legs.'],
  [/kickback/i, 'Glutes', 'Keep your hips level as you extend one leg behind you.'],
  [/side-lying leg raise/i, 'Glutes', 'Stack your hips. Lift the upper leg without rolling back.'],
  [/cable hip abduction|standing (hip )?abductor/i, 'Glutes', 'Stay upright and move one leg out to the side under control.'],
  [/hip thrust/i, 'Glutes', 'Plant both feet. Lift through the hips and finish with ribs down.'],
  [/abduction/i, 'Glutes', 'Keep hips against the seat. Press the pads apart and return slowly.'],
  [/leg curl|hamstring curl/i, 'Hamstrings', 'Align knees with the machine pivot. Keep hips still as you curl.'],
  [/leg extension/i, 'Quads', 'Align knees with the pivot. Extend smoothly and lower under control.'],
  [/leg press/i, 'Quads', 'Keep hips on the pad and feet flat. Track knees over toes.'],
  [/split squat/i, 'Quads', 'Plant the front foot. Lower with control and press through the whole foot.'],
  [/squat/i, 'Quads', 'Keep your whole foot planted. Let your knees follow your toes.'],
  [/calf raise/i, 'Calves', 'Rise onto the balls of your feet. Pause and lower without bouncing.'],
]

// Each path describes one side of the body, mirrored at the midline.
const regions = {
  Chest: 'M31 26Q40 22 44 27V37Q32 41 27 33Z',
  Shoulders: 'M30 23Q19 22 19 36Q29 36 30 23',
  Biceps: 'M20 36L28 34Q27 49 17 52Z',
  Abs: 'M37 41H44V65Q36 62 37 41',
  Quads: 'M31 73Q28 86 35 103L41 101L44 79Z',
  'Upper back': 'M28 24L42 18L44 49L32 39Z',
  Lats: 'M28 34L43 41L39 59L33 51Z',
  Glutes: 'M31 66Q44 59 44 76Q42 82 29 77Z',
  Hamstrings: 'M30 79L43 81L40 102H35Z',
  Calves: 'M34 109Q30 119 37 130L40 125L41 109Z',
}
regions['Rear delts'] = regions.Shoulders
regions.Triceps = regions.Biceps
const rear = ['Rear delts', 'Triceps', 'Upper back', 'Lats', 'Glutes', 'Hamstrings', 'Calves']

function MuscleMap({ muscle }) {
  const back = rear.includes(muscle)
  return <svg className="lift-map" viewBox="0 0 90 150" role="img" aria-label={muscle + (back ? ', back view' : ', front view')}>
    <ellipse cx="45" cy="10" rx="8" ry="10" fill="#7088aa"/>
    {[false,true].map(mirror => <g key={String(mirror)} transform={mirror ? 'translate(90 0) scale(-1 1)' : undefined}>
      <path fill="#526b90" d="M45 16H41L39 20L25 24Q19 25 18 37L15 51Q10 56 8 71L5 80L9 84L14 75L15 70L22 55L29 40L34 56L29 72Q26 87 33 105Q30 115 35 128L36 138L32 145H42L41 136L43 111L42 105L45 81Z"/>
      <path fill="none" stroke="#172947" strokeWidth="1.4" d={back ? 'M25 27L42 39L45 59M29 78Q39 82 45 76M34 107L42 107' : 'M27 33Q35 41 45 37M31 68L45 78M33 103L42 105'}/>
      <path fill="#58caff" d={regions[muscle]}/>
    </g>)}
  </svg>
}

export default function WorkoutTechnique({ move, setup }) {
  const cue = cues.find(([pattern]) => pattern.test(move.name))
  const muscle = move.primary?.startsWith('Glute') ? 'Glutes' : cue?.[1] ?? move.group
  return <div className="lift-technique">
    {regions[muscle] && <MuscleMap muscle={muscle}/>}
    <div>
      <strong>{move.primary || (muscle === 'Other' ? 'Setup' : muscle)}</strong>
      {move.reference && <small>{move.reference}</small>}
      <p>{cue?.[2] ?? 'Save the equipment and load convention for this exercise to compare future sessions.'}</p>
      <button onClick={setup}><MapPin size={14}/>{move.station || 'Set station'} · {move.convention}</button>
    </div>
  </div>
}
