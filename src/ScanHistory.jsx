import { useId, useLayoutEffect, useRef, useState } from 'react'
import { scanValue } from './workoutSession'

const month = new Intl.DateTimeFormat('en-US', { month:'short', day:'numeric' })

export default function ScanHistory({ scans, metric, goal, first, last, onPick, reveal }) {
  const gradient = useId()
  const rail = useRef(null)
  const drag = useRef(null)
  const [edge, setEdge] = useState('end')
  const values = scans.map(scan => scanValue(scan, metric))
  const measured = values.filter(n => n != null)
  const target = metric === 'fatPct' && goal > 0 ? Number(goal) : null
  const domain = target == null ? measured : [...measured,target]
  const min = Math.min(...domain), max = Math.max(...domain)
  const y = n => max === min ? 52 : 16 + (max - n) / (max - min) * 76
  const count = scans.length
  const x = i => (i + .5) * 100 / count
  const selected = scanValue(last,metric)
  const groups = []
  values.forEach((n,i) => {
    if (n == null) return
    if (values[i-1] == null) groups.push([])
    groups.at(-1).push({i,point:x(i)+','+y(n)})
  })

  function track(node) {
    const { scrollLeft, scrollWidth, clientWidth } = node
    const remaining = scrollWidth - clientWidth
    node.parentElement.style.setProperty('--thumb',clientWidth / scrollWidth * 100 + '%')
    node.parentElement.style.setProperty('--offset',Math.max(0,Math.min(remaining,scrollLeft)) / scrollWidth * 100 + '%')
    setEdge(remaining < 2 ? 'all' : remaining - scrollLeft < 2 ? 'end' : 'past')
  }
  useLayoutEffect(() => {
    const node = rail.current
    let fraction = 1
    let previousRange = 0
    const resize = () => {
      if (!node.clientWidth) return
      previousRange = node.scrollWidth - node.clientWidth
      node.scrollLeft = fraction * previousRange
      track(node)
    }
    const remember = () => {
      const range = node.scrollWidth - node.clientWidth
      // Resizing can clamp the scroll offset before ResizeObserver fires.
      if (range > 0 && range === previousRange) {
        fraction = range - node.scrollLeft < 2 ? 1 : Math.max(0,node.scrollLeft / range)
      }
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    node.addEventListener('scroll',remember)
    return () => { observer.disconnect(); node.removeEventListener('scroll',remember) }
  }, [count])
  useLayoutEffect(() => {
    if (!reveal) return
    const node = rail.current
    const point = node.querySelector('[data-date="'+reveal.date+'"]')
    if (point) node.scrollLeft = point.offsetLeft + (point.offsetWidth - node.clientWidth)/2
  }, [reveal])

  function pan() {
    const node = rail.current
    node.scrollTo({left:edge === 'past' ? node.scrollWidth : node.scrollLeft - node.clientWidth * .8,
      behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
  }
  function move(e) {
    if (!drag.current || !(e.buttons & 1)) return
    const dx = e.clientX - drag.current.x
    if (Math.abs(dx) < 5 && !drag.current.moved) return
    const node = e.currentTarget
    if (!drag.current.moved) {
      node.setPointerCapture(e.pointerId)
      drag.current.moved = true
    }
    node.scrollLeft = drag.current.left - dx
  }
  return <div className="scan-plot" data-no-carousel-swipe="true">
    {edge !== 'all' && <button className="scan-pan" onClick={pan}>{edge === 'past' ? 'Latest ›' : '‹ Older'}</button>}
    <div className="scan-rail" ref={rail} onScroll={e => track(e.currentTarget)}
      onPointerDown={e => { drag.current = e.pointerType === 'mouse' && e.button === 0 ? {x:e.clientX,left:e.currentTarget.scrollLeft} : null }}
      onPointerMove={move} onPointerCancel={() => { drag.current=null }}
      onPointerUp={() => { drag.current=null }}>
        <div className="scan-series" style={{'--scans':count}}>
        <svg viewBox="0 0 100 110" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".2"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
          </linearGradient></defs>
          {groups.map(group => {
            const points = group.map(p => p.point).join(' ')
            const focus = group.filter(({i}) => scans[i].date >= (first ?? last).date && scans[i].date <= last.date)
            return <g key={group[0].i}>
              <polygon points={x(group[0].i)+',110 '+points+' '+x(group.at(-1).i)+',110'} fill={'url(#'+gradient+')'}/>
              <polyline points={points} opacity=".45"/>
              {focus.length > 1 && <polyline points={focus.map(p => p.point).join(' ')} strokeWidth="2.8"/>}
            </g>
          })}
        </svg>
        {scans.map(({date},i) => {
          const value = values[i]
          const label = month.format(new Date(date+'T12:00:00'))
          return <button key={date} data-date={date} aria-pressed={date===first?.date || date===last.date}
            aria-label={date+', '+(value == null ? 'not measured' : value+(metric==='fatPct'?'%':' kg'))}
            onClick={() => onPick(date)}>
            {value != null ? <i style={{top:y(value)}}/> : <span className="scan-gap">—</span>}
            <span>{label}</span><span>{date.slice(0,4)}</span>
          </button>
        })}
      </div>
    </div>
    {target != null && <div className="scan-goal"><i style={{top:y(target)}}/>Goal {target}%
      <span>{selected == null ? '' : selected <= target ? 'Goal reached' : (selected-target).toFixed(1)+' pts to goal'}</span>
    </div>}
    {edge !== 'all' && <div className="scan-track"/>}
  </div>
}
