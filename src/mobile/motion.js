import { useLayoutEffect, useRef } from 'react'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { isNativeApp } from '../platform'

export function tactileTap() {
  if (isNativeApp() && motionEnabled()) {
    Haptics.impact({style:ImpactStyle.Light}).catch(() => {})
  }
}

export const motionEnabled = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
const spring = 'cubic-bezier(.2,.9,.24,1.08)'

// Safari doesn't focus tapped buttons. Keep the trigger for this render only.
let trigger
export function rememberTrigger(event) {
  const button = event.target.closest('button')
  if (!button || button.closest('.sheet-viewport')) return
  const source = button.closest('.home-week,.home-allocation,.food-journal-entry,.day-feature,.food-preset,.lift-companion,.lift-links,.ft-lift') || button
  trigger = source
  requestAnimationFrame(() => { if (trigger === source) trigger = null })
}

function sheetOrigin(panel, source) {
  const from = source?.isConnected && source.getBoundingClientRect()
  if (!from?.width || from.bottom < 0 || from.top > innerHeight) return 'translateY(70px) scale(.96)'
  const to = panel.getBoundingClientRect()
  const x = from.left + from.width/2 - to.left - to.width/2
  const y = from.top + from.height/2 - to.top - to.height/2
  const scale = Math.max(.52, Math.min(.86, from.width / to.width))
  return `translate(${x}px,${y}px) scale(${scale})`
}

export function useSheetMotion(open, panelRef, onClose) {
  const source = useRef(null)
  const drag = useRef(null)
  const closing = useRef(false)

  useLayoutEffect(() => {
    if (!open || !document.querySelector('.mobile-app')) return
    const panel = panelRef.current
    const backdrop = panel.closest('.sheet-viewport').querySelector('.backdrop')
    source.current = trigger
    if (motionEnabled() && window.innerWidth < 600) {
      panel.animate([{transform:'translateY(100%)'}, {transform:'none'}],
        {duration:300,easing:'cubic-bezier(.16,.8,.23,1)'})
    } else if (motionEnabled()) {
      panel.animate([
        { transform:sheetOrigin(panel, trigger), opacity:0 },
        { opacity:1, offset:.46 },
        { transform:'none', opacity:1 },
      ], { duration:380, easing:spring })
    }
    return () => {
      closing.current = false
      drag.current = null
      for (const animation of [...panel.getAnimations(), ...backdrop.getAnimations()]) {
        animation.onfinish = null
        animation.cancel()
      }
    }
  }, [open, panelRef])

  function dismiss() {
    if (closing.current) return
    const panel = panelRef.current
    if (!panel) return
    if (!motionEnabled() || !document.querySelector('.mobile-app')) {
      panel.style.transform = ''
      if (drag.current) drag.current.backdrop.style.opacity = ''
      return onClose()
    }
    closing.current = true
    const backdrop = panel.closest('.sheet-viewport').querySelector('.backdrop')
    const end = drag.current || window.innerWidth < 600 ? 'translateY(100%)' : sheetOrigin(panel, source.current)
    const exit = panel.animate([
      { transform:getComputedStyle(panel).transform, opacity:1 },
      { transform:end, opacity:window.innerWidth < 600 ? 1 : 0 },
    ], { duration:190, easing:'cubic-bezier(.4,0,.7,.4)', fill:'forwards' })
    const fade = backdrop.animate([{opacity:getComputedStyle(backdrop).opacity},{opacity:0}], {duration:190,fill:'forwards'})
    exit.onfinish = () => {
      if (panelRef.current !== panel) return
      onClose()
      // A busy form can decline dismissal.
      requestAnimationFrame(() => {
        if (panelRef.current !== panel) return
        closing.current = false
        exit.cancel()
        fade.cancel()
        backdrop.style.opacity = ''
        panel.style.transform = ''
      })
    }
  }

  function release(event) {
    const start = drag.current
    if (!start || start.id !== event.pointerId) return
    const panel = panelRef.current
    const distance = Math.max(0, event.clientY - start.y)
    const velocity = distance / Math.max(1, event.timeStamp - start.time)
    if (event.type === 'pointerup' && (distance > Math.min(100, panel.clientHeight * .25) || (distance > 28 && velocity > .55))) {
      dismiss()
    } else {
      const from = panel.style.transform
      start.backdrop.style.opacity = ''
      panel.style.transform = ''
      if (from && motionEnabled()) panel.animate([{transform:from},{transform:'none'}],{duration:290,easing:spring})
    }
    drag.current = null
  }

  return { dismiss, handle:{
    onPointerDown(event) {
      if (!event.isPrimary || event.button !== 0 || closing.current) return
      event.currentTarget.setPointerCapture(event.pointerId)
      const backdrop = panelRef.current.closest('.sheet-viewport').querySelector('.backdrop')
      drag.current = { id:event.pointerId, y:event.clientY, time:event.timeStamp, backdrop }
    },
    onPointerMove(event) {
      if (drag.current?.id !== event.pointerId) return
      const y = event.clientY - drag.current.y
      drag.current.backdrop.style.opacity = Math.max(.25, 1 - Math.max(0,y)/360)
      panelRef.current.style.transform = `translateY(${y < 0 ? y * .12 : y}px)`
    },
    onPointerUp:release, onPointerCancel:release, onLostPointerCapture:release,
  }}
}

export function useDockMarker(tab, hidden) {
  const rail = useRef(null)
  useLayoutEffect(() => {
    const button = rail.current?.querySelector('[aria-current="page"]')
    if (!button || hidden) return
    const marker = rail.current.querySelector('.dock-marker')
    const place = () => {
      marker.style.width = button.offsetWidth + 'px'
      marker.style.height = button.offsetHeight + 'px'
      marker.style.transform = `translate(${button.offsetLeft}px,${button.offsetTop}px)`
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(button)
    observer.observe(rail.current)
    return () => observer.disconnect()
  }, [tab, hidden])
  return rail
}
