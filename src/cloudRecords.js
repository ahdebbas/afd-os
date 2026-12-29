// Compare JSON structurally. Postgres jsonb may reorder object properties.
export function sameRecord(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && sameRecord(a[k], b[k]))
}

const object = value => value && typeof value === 'object' && !Array.isArray(value)
const recordId = record => record?.uid ?? record?.id ?? record?.date ?? record?.ticker

// Compute both possible resolutions. Keep independent additions and removals
// on either side, even when a third record in the collection needs a choice.
// Never combine fields of a single meal, scan, transaction or workout.
export function mergeRecords(key, base, local, remote) {
  const conflicts = []
  function visit(before, device, cloud, path, atomic = false) {
    if (sameRecord(device, cloud) || sameRecord(before, cloud)) return [device, device]
    if (sameRecord(before, device)) return [cloud, cloud]
    if (!atomic && Array.isArray(device) && Array.isArray(cloud) && (before === undefined || Array.isArray(before))) {
      const lists = [before ?? [], device, cloud]
      const maps = lists.map(rows => new Map(rows.map(row => [recordId(row), row])))
      if (maps.every((map, i) => !map.has(undefined) && !map.has(null) && map.size === lists[i].length)) {
        const ids = new Set([...maps[1].keys(), ...maps[2].keys()])
        const paired = [...ids].map(id => visit(...maps.map(map => map.get(id)), [...path, id], true))
        return [0, 1].map(i => paired.map(pair => pair[i]).filter(item => item !== undefined))
      }
    }
    // Other objects (including financial and draft snapshots) are one unit.
    if (!path.length && ['afd-food-log','afd-food-coverage','afd-weights','afd-weights-beirut','afd-fit-exercise-progress','afd-workout-swaps'].includes(key)
      && (before === undefined || object(before)) && object(device) && object(cloud)) {
      const paired = [...new Set([...Object.keys(device), ...Object.keys(cloud)])].map(k =>
        [k, visit(before?.[k], device[k], cloud[k], [k], key !== 'afd-food-log')])
      return [0, 1].map(i => Object.fromEntries(paired.filter(([, pair]) => pair[i] !== undefined).map(([k, pair]) => [k, pair[i]])))
    }
    conflicts.push({ path: path.join(' / ') || key, local: device, remote: cloud })
    return [device, cloud]
  }
  const [keepLocal, keepRemote] = visit(base, local, remote, [])
  return { local: keepLocal, remote: keepRemote, conflicts, paths: conflicts.map(item => item.path) }
}

// A finish, edit or retry is a replacement of a known revision. An insert
// collision or stale version reads the newest row before making any decision.
export async function conditionalWrite(client, userId, key, value, revision, signal) {
  const table = client.from('app_state')
  const ownerKey = { user_id: userId, key }
  const query = revision
    ? table.update({ value }).eq('user_id', userId).eq('key', key).eq('updated_at', revision)
    : table.insert({ ...ownerKey, value })
  const { data, error } = await query.select('updated_at').abortSignal(signal)
  if (error && error.code !== '23505') throw error
  if (data?.[0]?.updated_at) return { revision: data[0].updated_at }
  const fresh = await client.from('app_state').select('value,updated_at').eq('user_id', userId).eq('key', key).abortSignal(signal)
  if (fresh.error) throw fresh.error
  if (!Array.isArray(fresh.data)) throw new Error('Invalid sync response')
  return { current: fresh.data[0] ?? null }
}

export async function withDeadline(request, ms = 15000) {
  const controller = new AbortController()
  let timer
  try {
    return await Promise.race([
      request(controller.signal),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Connection took too long. Please retry.'))
          controller.abort()
        }, ms)
      }),
    ])
  } finally { clearTimeout(timer) }
}
