import { useRef } from 'react'
import { Check, ChevronLeft, ChevronRight, Dumbbell } from 'lucide-react'
import { motionEnabled } from './mobile/motion'
import { shiftDay } from './mobile/trends'
import { adjacentWorkoutDate, calendarRange } from './workoutCalendarRange'

const dateOf = day => new Date(day+'T12:00:00')
const shortDate = day => dateOf(day).toLocaleDateString('en-US',{month:'short',day:'numeric'})
const weekdayDate = day => dateOf(day).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})
const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']

function turnPage(paper, direction) {
  if (!motionEnabled()) return
  // Keep the outgoing sheet visible underneath the binding until the turn finishes.
  const book = paper.parentElement
  paper.getAnimations().forEach(animation => animation.cancel())
  book.querySelector('.ft-paper[inert]')?.remove()
  const old = paper.cloneNode(true)
  old.inert = true
  old.setAttribute('aria-hidden','true')
  book.append(old)
  const frames = [
    {transform:'rotateX(0deg)',opacity:1},
    {transform:'rotateX(-55deg)',opacity:.86},
    {transform:'rotateX(-89deg)',opacity:0},
  ]
  const turning = direction > 0 ? old : paper
  old.style.zIndex = direction > 0 ? 2 : 0
  const animation = turning.animate(direction > 0 ? frames : frames.reverse(),{
    duration:350,easing:'cubic-bezier(.25,.7,.24,1)',
  })
  animation.onfinish = animation.oncancel = () => old.remove()
}

export default function WorkoutCalendar({sessions,today,navigate,selectDate,pickDay,selectedDate,training,monthly,setMonthly}) {
  const paper = useRef(null)
  const touch = useRef(null)
  const range = calendarRange(selectedDate,monthly)
  const {start,end,offset,length} = range
  const entries = sessions.filter(s => s.date >= start && s.date <= end)
  const byDay = new Map()
  for (const session of entries) {
    if (!byDay.has(session.date)) byDay.set(session.date,[])
    byDay.get(session.date).push(session.name)
  }
  const currentWeek = start === training.weekStart
  const month = dateOf(selectedDate).toLocaleDateString('en-US',{month:'long'})
  const period = monthly ? 'month' : 'week'
  const label = monthly ? month : currentWeek ? 'This week' : shortDate(start)+' – '+shortDate(end)
  const count = byDay.size
  const {target} = training
  const move = direction => {
    const next = adjacentWorkoutDate(range,monthly,direction,sessions,today)
    if (!next) return
    if (monthly) turnPage(paper.current,direction)
    else if (motionEnabled()) paper.current.querySelector('.ft-days').animate([
      {transform:'translateX('+direction*18+'px)',opacity:.4},{transform:'none',opacity:1},
    ],{duration:240,easing:'ease-out'})
    selectDate(next)
  }
  const swipe = event => {
    const from = touch.current
    touch.current = null
    if (!from || event.touches.length) return
    const to = event.changedTouches[0]
    const x = to.clientX - from.clientX
    if (Math.abs(x)>45 && Math.abs(x)>Math.abs(to.clientY-from.clientY)*1.5) move(x>0?-1:1)
  }
  return <>
    <section className="ft-calendar" aria-label="Training calendar" data-no-carousel-swipe="true"
      onTouchStart={event => {touch.current = event.touches.length===1 ? event.touches[0] : null}}
      onTouchCancel={() => {touch.current=null}} onTouchEnd={swipe}>
      <div className="ft-binding" aria-hidden="true">{Array.from({length:12},(_,i)=><i key={i}/>)}</div>
      <div className="ft-paper" ref={paper}>
        <div className="ft-calendar-head">
          <h3 aria-label={month+' '+selectedDate.slice(0,4)}>
            <span className="ft-month-long">{month}</span><span className="ft-month-short">{month.slice(0,3)}</span>
            {' '}<span className="ft-year">{selectedDate.slice(0,4)}</span>
          </h3>
          <div className="ft-calendar-view" role="group" aria-label="Calendar view">
            <button aria-pressed={!monthly} onClick={() => setMonthly(false)}>Week</button>
            <button aria-pressed={monthly} onClick={() => setMonthly(true)}>Month</button>
          </div>
          <button aria-label={'Previous '+period} onClick={() => move(-1)}><ChevronLeft size={17}/></button>
          <button aria-label={'Next '+period} disabled={end>=today} onClick={() => move(1)}><ChevronRight size={17}/></button>
        </div>
        <div className="ft-weekdays" aria-hidden="true">{weekdays.map(day=><span key={day}>{day}</span>)}</div>
        <div className="ft-days" style={{'--rows':Math.ceil((length+offset)/7)}}>
          {Array.from({length},(_,i) => {
            const day = shiftDay(start,i)
            const names = byDay.get(day)
            return <button key={day} data-date={day} disabled={day>today}
              style={i===0?{gridColumnStart:offset+1}:undefined}
              aria-current={day===today?'date':undefined} aria-pressed={day===selectedDate}
              aria-label={weekdayDate(day)+(day===today?', Today':'')+(names?', '+names.join(', '):day<=today?', no workout logged':'')}
              className={names?'trained':undefined} onClick={() => pickDay(day)}>
              <span>{Number(day.slice(-2))}{names && <Check aria-hidden="true"/>}</span>
            </button>
          })}
        </div>
        <div className="ft-goal" aria-live="polite">
          <span>{label} · All gyms</span>
          {monthly ? <strong>{entries.length} {entries.length===1?'workout':'workouts'}</strong> :
            <strong aria-label={count+' training days, weekly goal '+target}>{count} / {target} {target===1?'day':'days'}{count>=target && <Check size={14}/>}</strong>}
        </div>
        {!monthly && <div className="ft-track" aria-hidden="true">
          {Array.from({length:target},(_,i) => <i key={i} className={i<count?'filled':''}/>)}
        </div>}
      </div>
    </section>
    <section className="ft-recent-workouts">
      <div className="ft-between">
        <h3>{monthly?month+' workouts':currentWeek?'Recent workouts':'Week’s workouts'}</h3>
        <button onClick={() => navigate('history')}>History<ChevronRight size={15}/></button>
      </div>
      {entries.length ? entries.slice(0,3).map((session,i) =>
        <button key={session.id ?? i} onClick={() => navigate('recap',{session})}>
          <Dumbbell size={18}/><span>{session.name}</span>
          <strong>{weekdayDate(session.date)}</strong><ChevronRight size={15}/>
        </button>) : <p className="ft-note">No workouts logged {monthly?'this month':'this week'}.</p>}
    </section>
  </>
}
