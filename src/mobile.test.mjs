import test from 'node:test'
import assert from 'node:assert/strict'
import { marketSeries, shiftDay, weightSeries, weightStats } from './mobile/trends.js'
import { CLOUD_STATE_KEYS } from './cloudSync.js'

test('weight readings prefer scale entries without overwriting same-day scans', () => {
  const scan = { date:'2026-12-12', weight:79, fatPct:16 }
  const result = weightSeries([scan], [
    { date:'2026-12-10', weight:83 }, { date:scan.date, weight:78 },
    { date:'2026-12-19', weight:74 }, { date:'2026-12-17', weight:77.5 },
    { date:'2026-12-16', weight:null }, { date:'2026-02-30', weight:80 },
  ], '2026-12-17')
  assert.equal(scan.weight, 79)
  assert.deepEqual(result.map(p => p.value), [83, 78, 77.5])
  const stats = weightStats(result,'2026-12-17',7)
  assert.equal(stats.change,-0.5)
  assert.equal(stats.average,77.75)
  assert.equal(weightStats(result,'2026-12-17',30).change,-5.5)
  assert.equal(weightStats(result,'2027-01-01',7).change,null)
  assert.equal(weightStats([],'2027-01-01',7).average,null)
  assert.ok(CLOUD_STATE_KEYS.includes('afd-weigh-ins'))
})

test('market charts stop at the most recent holdings change or unknown position', () => {
  const current = { date:'2027-01-02', marketTotal:300, positionsKey:'today', sarwaTrade:0 }
  const back = (days, positionsKey) => ({ ...current, date:shiftDay(current.date,-days), positionsKey, marketTotal:300-days })
  const history = [back(15,'today'),back(1,'today'),back(3,'today'),back(10,'other'),back(8,'today')]
  assert.deepEqual(marketSeries(history,current,7).map(p => p.value), [297,299,300])
  assert.deepEqual(marketSeries(history,current,30).map(p => p.value), [292,297,299,300])
  assert.deepEqual(marketSeries([...history,back(2)],current,90).map(p => p.value), [299,300])
  assert.equal(marketSeries([],current,30).length,1)
})
