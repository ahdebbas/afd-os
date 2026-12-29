import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Eye, EyeOff, Plus, Table2 } from 'lucide-react'
import { Sheet } from '../ui'
import './money.css'

export function Top({ title, back, hidden, toggle, add, addLabel, children }) {
  return <div className="money-top">
    {back && <button aria-label="Back" onClick={back}><ChevronLeft/></button>}
    <h1>{title}</h1>
    {children}
    <button aria-label={hidden ? 'Show balances' : 'Hide balances'} onClick={toggle}>{hidden ? <EyeOff/> : <Eye/>}</button>
    {!hidden && add && <button onClick={add} aria-label={addLabel} className="money-plus"><Plus/></button>}
  </div>
}

export function Line({ icon: Icon, leading, title, detail, value, onClick, color }) {
  const Item = onClick ? 'button' : 'div'
  return <Item className="money-line" onClick={onClick} type={onClick ? 'button' : undefined}>
    {leading}
    {Icon && <Icon size={19} strokeWidth={1.8} aria-hidden="true"/>}
    <span>{title}{detail && <small>{detail}</small>}</span>
    {value != null && <strong style={{color}}>{value}</strong>}
    {onClick && <ChevronRight size={15} aria-hidden="true"/>}
  </Item>
}

export function Options({ choices, active, change, label, subtle }) {
  return <div className={'money-options' + (subtle ? ' subtle' : '')} role="group" aria-label={label}>
    {Object.entries(choices).map(([key,text]) => <button key={key} type="button" aria-pressed={String(active) === key} onClick={() => change(key)}>{text}</button>)}
  </div>
}

export function Modal({ title, close, children }) {
  return createPortal(<Sheet open title={title} onClose={close}><div className="money-form">{children}</div></Sheet>, document.body)
}

export function Action({ onClick, children, soft, submit, disabled }) {
  return <button type={submit ? 'submit' : 'button'} disabled={disabled} onClick={onClick} className={'money-action' + (soft ? ' soft' : '')}>{children}</button>
}

export function Field({ label, type='text', value, onChange, options, ...props }) {
  const attrs = { value, onChange: e => onChange(e.target.value), ...props }
  return <label className="money-field">{label}
    {options ? <select {...attrs}>{Object.entries(options).map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select>
      : <input type={type} {...attrs}/>}
  </label>
}

const dayLabel = date => new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'})
const digits = value => value.toLocaleString('en-US', {maximumFractionDigits:2})
const axis = value => Math.abs(value) < 1e5 ? Math.round(value).toLocaleString('en-US') :
  value.toLocaleString('en-US',{notation:'compact', maximumFractionDigits:2})

export function MoneyPlot({ points, floor, step, label, compact = false }) {
  const id = useId()
  const dragging = useRef(false)
  const [picked, setPicked] = useState(null)
  if (points.length < 2) return <p className="money-note">Your trend starts after two comparable observations.</p>
  const start = Date.parse(points[0].date), end = Date.parse(points.at(-1).date)
  const left = compact ? 7 : 48
  const x = item => left + (Date.parse(item.date) - start) / (end - start) * (326-left)
  const levels = points.map(p=>p.value)
  if (floor != null) levels.push(floor)
  const min = Math.min(...levels), max = Math.max(...levels)
  const portfolio = !step && floor == null
  const gap = Math.max((max-min) * .17, 3)
  let dy = (max - min + gap * 2) / 4
  let ceiling = max + gap
  if (portfolio && !compact) {
    // Align the five grid lines to rounded dollar amounts with room for the endpoints.
    const unit = 10 ** Math.floor(Math.log10(dy))
    dy = Math.ceil(dy / unit * 2) * unit / 2
    ceiling = Math.round((max + min) / (2 * dy)) * dy + 2 * dy
  }
  const y = value => 10 + ((ceiling - value) / dy) * 27
  const segments = points.map((p,i) => i === 0 ? 'M'+left+' '+y(p.value) : step ? 'H'+x(p)+' V'+y(p.value) : 'L'+x(p)+' '+y(p.value)).join(' ')
  const index = points.findIndex(p => p.date === picked)
  const target = points[index] || points.at(-1)
  const tooltipX = Math.min(236, Math.max(133, x(target)))
  const tooltipY = y(target.value) > 55 ? y(target.value)-32 : y(target.value)+31
  const pick = e => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX-rect.left)/rect.width * 334
    setPicked(points.reduce((a,p) => Math.abs(px-x(a)) <= Math.abs(px-x(p)) ? a : p).date)
  }
  return <div className="money-chart">
    <div className="money-plot">
    <svg data-plot-start={left} viewBox="0 0 334 145" aria-label={label} role="slider" tabIndex={0} aria-valuemin={1} aria-valuemax={points.length}
      aria-valuenow={index < 0 ? points.length : index+1} aria-valuetext={target.date+' USD '+digits(target.value)}
      onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}
      onKeyDown={e=>{
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        const n = index < 0 ? points.length-1 : index
        setPicked(points[e.key==='Home' ? 0 : e.key==='End' ? points.length-1 : Math.max(0, Math.min(points.length-1,n+(e.key==='ArrowRight'?1:-1)))].date)
      }}
      onPointerDown={e=>{dragging.current=true;e.currentTarget.setPointerCapture(e.pointerId);pick(e)}}
      onPointerMove={e=>{if(dragging.current) pick(e)}} onLostPointerCapture={()=>{dragging.current=false}}>
      <defs><linearGradient id={id} x2="0" y2="100%"><stop stopColor="currentColor" stopOpacity=".26"/><stop offset="1" stopColor="currentColor" stopOpacity=".015"/></linearGradient></defs>
      {(compact ? [0,2,4] : [0,1,2,3,4]).map(i => <g key={i}>
        {!compact && <text x={42} y={14+27*i} textAnchor="end">{axis(ceiling-dy*i)}</text>}
        <path d={'M'+left+' '+(10+27*i)+'H326'} stroke="var(--line)" strokeDasharray="4 3"/>
      </g>)}
      <path className="plot-fill" d={segments+' V118 H'+left+'Z'} fill={'url(#'+id+')'}/>
      <path className="plot-line" d={segments} stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" fill="none"/>
      {floor!=null && <>
        <path d={'M48 '+y(floor)+'H326'} stroke="var(--ink-2)" strokeDasharray="4 3"/>
        <text x="51" y={y(floor)-5}>Buffer {axis(floor)}</text>
      </>}
      {(points.length < 4 ? [points[0],points.at(-1)] : [points[0],points[Math.floor(points.length/2)],points.at(-1)]).map((p,i,list) =>
        <text key={p.date} x={left+i*(326-left)/(list.length-1)} textAnchor={!i?'start':i===list.length-1?'end':'middle'} y="139">{dayLabel(p.date)}</text>)}
      {index>=0 && <path d={'M'+x(target)+' 8V118'} stroke="currentColor" strokeDasharray="3 2"/>}
      {portfolio && <circle className="money-focus" cx={x(target)} cy={y(target.value)} r="9" fill="none" stroke="currentColor" strokeWidth="2"/>}
      <circle className="plot-point" cx={x(target)} cy={y(target.value)} r="5" fill="currentColor" stroke="var(--surface)" strokeWidth={2}/>
    </svg>
    {index >= 0 && portfolio && <span aria-hidden="true" className="money-tooltip"
      style={{left:tooltipX/334*100+'%',top:tooltipY/145*100+'%'}}>
      {dayLabel(target.date)} · ${digits(target.value)}
    </span>}
    </div>
    <details>
      {portfolio ?
        <summary aria-label="Portfolio value history"><Table2 size={17}/></summary> :
        <summary>{target.date} · USD {digits(target.value)} · {points.length-1} days ahead</summary>}
      <table><caption>{label} · USD</caption><tbody>{points.map(p=><tr key={p.date}><th scope="row">{p.date}</th><td>{digits(p.value)}</td></tr>)}</tbody></table>
    </details>
  </div>
}
