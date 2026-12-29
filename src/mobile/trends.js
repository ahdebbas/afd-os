import { dateKey, isDateKey } from '../dates.js'

export function shiftDay(key, offset) {
  const day = new Date(key + 'T12:00:00')
  day.setDate(day.getDate() + offset)
  return dateKey(day)
}

export function weightSeries(scans, weights, today) {
  // A scale entry takes priority for the chart only. Never overwrite a scan.
  const byDay = new Map()
  for (const item of [...scans, ...weights]) {
    const { date, weight } = item ?? {}
    if (isDateKey(date) && date <= today && Number.isFinite(+weight) && +weight > 0) byDay.set(date, +weight)
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }))
}

export function weightStats(series, today, range) {
  const start = shiftDay(today, 1 - range), weekStart = shiftDay(today, -6)
  const recent = series.filter(point => point.date >= start)
  const week = series.filter(point => point.date >= weekStart)
  return {
    recent, latest: series.at(-1),
    average: week.length ? week.reduce((sum, point) => sum + point.value, 0) / week.length : null,
    change: recent.length >= 2 ? +(recent.at(-1).value - recent[0].value).toFixed(2) : null,
  }
}

export function marketSeries(history, current, range) {
  const since = shiftDay(current.date, -range)
  const days = history.filter(item => isDateKey(item?.date) && item.date < current.date && item.date >= since)
    .sort((a, b) => a.date.localeCompare(b.date))
  const reset = days.findLastIndex(item => !current.positionsKey || item.positionsKey !== current.positionsKey ||
    (item.sarwaTrade == null) !== (current.sarwaTrade == null) || !Number.isFinite(item.marketTotal))
  return [...days.slice(reset + 1), current].map(item => ({ date: item.date, value: item.marketTotal }))
}

export function movingAverage(series) {
  let sum = 0, start = 0
  return series.map(({ date, value }, i) => {
    sum += value
    const since = shiftDay(date, -6)
    while (series[start].date < since) sum -= series[start++].value
    return { date, raw: value, value: sum / (i - start + 1), count: i - start + 1 }
  })
}
