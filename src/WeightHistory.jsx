import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronUp } from 'lucide-react'
import { bestSet } from './workoutSession'

const label = day => new Date(day + 'T12:00:00').toLocaleDateString('en-US', {month:'short',day:'numeric'})
const describe = set => (set.kg ? set.kg+' kg' : 'BW')+' × '+set.reps

// A single rail grows with the panel. History arrives newest first, filtered by setup.
export default function WeightHistory({ history, reuse, details, open, onOpen }) {
  const [selection, select] = useState(0)
  const id = useId()
  const panel = useRef(null)
  const grip = useRef(null)
  const drag = useRef(null)
  const dragged = useRef(false)
  const rail = useRef(null)
  const picked = history[selection] ? selection : 0
  const session = history[picked]
  const peaks = history.map(day=>bestSet(day.sets))
  const weighted = peaks.some(set=>set.kg>0)
  const value = set => weighted ? set.kg : set.reps
  const max = Math.max(1,...peaks.map(value))
  const best = peaks[picked]

  useLayoutEffect(()=>{
    const node = rail.current
    if (!node) return
    const align = () => {
      const button = node.querySelector('[aria-pressed=true]')
      if (button) node.scrollLeft = button.offsetLeft - (node.clientWidth-button.offsetWidth)/2
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(node)
    return ()=>observer.disconnect()
  }, [picked,history.length])

  function settle(next) {
    const node = panel.current
    node.removeAttribute('data-drag')
    node.style.removeProperty('--lift-open')
    onOpen(next)
    grip.current.focus({preventScroll:true})
  }
  function start(e) {
    if (!e.isPrimary || e.button!==0) return
    const node = panel.current
    const travel = node.offsetHeight - parseFloat(getComputedStyle(node).getPropertyValue('--peek'))
    dragged.current=false
    drag.current = {y:e.clientY,travel:Math.max(1,travel),moved:false}
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e) {
    const touch = drag.current
    if (!touch || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const delta = touch.y-e.clientY
    if (Math.abs(delta)<4 && !touch.moved) return
    touch.moved=true
    dragged.current=true
    panel.current.dataset.drag=''
    panel.current.style.setProperty('--lift-open',Math.max(0,Math.min(1,Number(open)+delta/touch.travel)))
  }
  function end(e) {
    const touch = drag.current
    drag.current=null
    if (!touch?.moved) return
    const delta = touch.y-e.clientY
    const threshold = Math.min(65,touch.travel*.3)
    settle(Math.abs(delta)>threshold ? delta>0 : open)
  }
  return <>
    {open && <button className="history-shade" aria-label="Close weight history" onClick={()=>settle(false)}/>}
    <section ref={panel} className="history-drawer" data-open={open || undefined}
      onKeyDown={e=>{if(e.key==='Escape') settle(false)}}>
      <button ref={grip} aria-controls={id} aria-expanded={open} className="history-handle"
        onPointerDown={start} onPointerMove={move} onPointerUp={end}
        onPointerCancel={()=>{drag.current=null;settle(open)}}
        onClick={e=>{if(!dragged.current || !e.detail) settle(!open)}}>
        Weight history<ChevronUp size={19}/>
      </button>
      {session ? <>
        <div className="history-summary" aria-live="polite">
          <small>{picked ? label(session.date) : 'Last session'}</small>
          <strong>{describe(best)}</strong>
        </div>
        <div className="history-rail" ref={rail} inert={!open} aria-label={weighted?'Max kg per session':'Max reps per session'}>
          {peaks.map((set,i)=><button key={history[i].id || i} aria-pressed={picked===i}
              aria-label={history[i].date+', '+describe(set)} onClick={()=>select(i)}>
            <b>{value(set)}</b><i style={{'--part':value(set)/max}}/><small>{label(history[i].date)}</small>
          </button>).reverse()}
        </div>
      </> : <p className="history-empty">No previous sets at this setup</p>}
      {!open && <button className="history-hit" aria-label="Expand exercise history"
        onPointerDown={start} onPointerMove={move} onPointerUp={end}
        onPointerCancel={()=>{drag.current=null;settle(false)}}
        onClick={e=>{if(!dragged.current || !e.detail) settle(true)}}/>}
      <div className="history-detail" id={id} inert={!open}>
        {session && <>
          <div className="history-heading"><b>{label(session.date)}</b>Max {weighted?'kg':'reps'} per workout</div>
          <div className="history-sets">{session.sets.map((set,i)=><div key={set.id || i}>Set {i+1}<b>{describe(set)}</b></div>)}</div>
          {reuse && <button className="ft-primary" onClick={()=>{settle(false);reuse(best)}}>Use {describe(best)}</button>}
        </>}
        <button className="history-more" onClick={()=>{settle(false);details()}}>Performance, technique and next exercises</button>
      </div>
    </section>
  </>
}
