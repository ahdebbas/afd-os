import { motionEnabled } from '../mobile/motion'

// Sample the rendered line so ranges with different numbers of observations
// can share a transition. The actual path is restored at the end.
function sample(line) {
  const length = line.getTotalLength()
  return Array.from({length:96}, (_, i) => line.getPointAtLength(length * i / 95))
}

export function capturePlot(root) {
  const line = root.querySelector('.portfolio-overview .plot-line')
  return line && motionEnabled() ? sample(line) : null
}

export function reshapePlot(root, previous) {
  const line = root.querySelector('.portfolio-overview .plot-line')
  if (!previous || !line || !motionEnabled()) return
  const svg = line.ownerSVGElement
  const fill = svg.querySelector('.plot-fill')
  const point = svg.querySelector('.plot-point')
  const next = sample(line)
  const path = line.getAttribute('d')
  const area = fill.getAttribute('d')
  const start = performance.now()
  let frame
  function finish() {
    cancelAnimationFrame(frame)
    line.setAttribute('d', path)
    fill.setAttribute('d', area)
    point.style.opacity = ''
    svg.removeEventListener('pointerdown', finish)
    svg.removeEventListener('keydown', finish)
  }
  function draw(now) {
    const remaining = Math.max(0, 1 - (now - start) / 330) ** 3
    if (!remaining) return finish()
    const d = 'M' + next.map(({x,y},i) => {
      const from = previous[i]
      return (x + (from.x-x)*remaining).toFixed(2) + ' ' + (y + (from.y-y)*remaining).toFixed(2)
    }).join('L')
    line.setAttribute('d', d)
    fill.setAttribute('d', d + ' V118 H' + svg.dataset.plotStart + 'Z')
    point.style.opacity = 1 - remaining
    frame = requestAnimationFrame(draw)
  }
  svg.addEventListener('pointerdown',finish)
  svg.addEventListener('keydown',finish)
  draw(start)
  return finish
}
