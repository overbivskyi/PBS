// Maps: travel times from the OpenStreetMap routing service (OSRM, routing.openstreetmap.de)
// and addresses to coordinates from Nominatim. No API key; both ask for a clear User-Agent and light use,
// so answers are cached and every call has a short timeout.
// If a service does not answer, the backup estimate from the spec is used:
// straight-line distance / a fixed average city speed (section 6, check 6).

const UA = 'SnaplyCourseDemo/1.0 (KSE student project; github.com/overbivskyi/PBS)'
const OSRM = { car: 'https://routing.openstreetmap.de/routed-car', foot: 'https://routing.openstreetmap.de/routed-foot' }
const NOMINATIM = 'https://nominatim.openstreetmap.org/search'
const TIMEOUT_MS = 4000

// Kyiv bounds: geocoding results outside are ignored.
const KYIV = { minLat: 50.2, maxLat: 50.65, minLon: 30.2, maxLon: 30.9 }
// Backup speeds in km/h, and extra minutes for parking / waiting / walking to the door.
const SPEED = { car: 25, public: 18, walking: 4.5 }
const EXTRA = { car: 5, public: 10, walking: 0 }

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

const coords = (points) => points.map((p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(';')

// Car minutes between all area centres, shaped like src/data/travel.json. Null if the service fails.
export async function carTable(areas) {
  try {
    const data = await getJson(`${OSRM.car}/table/v1/driving/${coords(areas)}?annotations=duration`)
    if (data.code !== 'Ok') return null
    const table = {}
    areas.forEach((a, i) => {
      table[a.id] = {}
      areas.forEach((b, j) => {
        // inside one area: about 10 minutes; between areas: route time + parking, rounded up to 5 minutes
        table[a.id][b.id] = i === j ? 10 : Math.ceil((data.durations[i][j] / 60 + EXTRA.car) / 5) * 5
      })
    })
    return table
  } catch {
    return null
  }
}

// ---------- travel time for one leg ----------

function km(a, b) {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLon = ((b.lon - a.lon) * Math.PI) / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// Typical slowdown at this time of day (OSRM has no live traffic): rush hours on weekdays.
export function rushFactor(transport, minuteOfDay) {
  if (transport === 'walking' || minuteOfDay == null) return 1
  const rush = (minuteOfDay >= 450 && minuteOfDay < 600) || (minuteOfDay >= 1020 && minuteOfDay < 1170) // 07:30–10:00, 17:00–19:30
  return rush ? 1.3 : 1
}

export function backupMinutes(a, b, transport) {
  // straight line × 1.4 for real streets, at the average speed for this transport
  return (km(a, b) * 1.4 / SPEED[transport]) * 60 + EXTRA[transport]
}

const routeCache = new Map()
// Free-flow minutes between two points for one transport; the backup estimate if the service fails.
export async function routeMinutes(a, b, transport) {
  const key = `${transport}:${coords([a, b])}`
  if (routeCache.has(key)) return routeCache.get(key)
  let minutes
  try {
    const profile = transport === 'walking' ? 'foot' : 'car'
    const data = await getJson(`${OSRM[profile]}/route/v1/driving/${coords([a, b])}?overview=false`)
    const sec = data.code === 'Ok' ? data.routes[0].duration : null
    if (sec == null) throw new Error('no route')
    // public transport: no free API, so car time × 1.6 plus waiting
    minutes = (transport === 'public' ? (sec / 60) * 1.6 : sec / 60) + EXTRA[transport]
  } catch {
    minutes = backupMinutes(a, b, transport)
  }
  if (routeCache.size > 5000) routeCache.clear()
  routeCache.set(key, minutes)
  return minutes
}

// ---------- addresses ----------

// Coordinates of an address in Kyiv, or null. `cache` is a { get(q), set(q, value) } store (the database).
// Kyiv has several streets with the same name, so the search looks near the client's area first
// (about 5 km around its centre) and only then in the whole city.
export async function geocode(address, cache, near) {
  const q = `${near ? `${near.lat.toFixed(2)},${near.lon.toFixed(2)}|` : ''}${address.trim().toLowerCase().replace(/\s+/g, ' ')}`
  const hit = cache.get(q)
  if (hit !== undefined) return hit
  const boxes = []
  if (near) boxes.push({ minLat: near.lat - 0.045, maxLat: near.lat + 0.045, minLon: near.lon - 0.07, maxLon: near.lon + 0.07 })
  boxes.push(KYIV)
  let place = null
  try {
    for (const box of boxes) {
      const params = new URLSearchParams({
        q: `${address}, Kyiv`, format: 'jsonv2', limit: '1', countrycodes: 'ua',
        viewbox: `${box.minLon},${box.maxLat},${box.maxLon},${box.minLat}`, bounded: '1',
      })
      const [r] = await getJson(`${NOMINATIM}?${params}`)
      if (r) {
        const p = { lat: Number(r.lat), lon: Number(r.lon) }
        if (p.lat > KYIV.minLat && p.lat < KYIV.maxLat && p.lon > KYIV.minLon && p.lon < KYIV.maxLon) {
          place = p
          break
        }
      }
    }
  } catch {
    return null // service down: do not cache, try again next time
  }
  cache.set(q, place)
  return place
}
