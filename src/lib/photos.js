// Demo photos from the Figma design (Unsplash, free to use under the Unsplash license).
// Generated photographers have no photos of their own, so each gets a stable pick from this list.
// Photos uploaded in Profile settings (data URLs) always win.

const IDS = [
  'photo-1563170446-9c3c0622d8a9', // portrait
  'photo-1536766768598-e09213fdcf22', // editorial
  'photo-1517462964-21fdcec3f25b', // studio
  'photo-1533392151650-269f96231f65', // black and white
  'photo-1654765437547-6b572f52ee1a', // fashion
  'photo-1783816297488-87b9c86dea7a', // couple
  'photo-1786189535576-0eb2b7969f37', // family
  'photo-1761211488163-67bc659a8180', // bride
]

export const PHOTOS = {
  portrait: IDS[0], editorial: IDS[1], studio: IDS[2], bw: IDS[3],
  fashion: IDS[4], couple: IDS[5], family: IDS[6], bride: IDS[7],
}

export function unsplash(id, width = 800) {
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=80`
}

function hashOf(text) {
  let h = 0
  for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

// Without an own photo a photographer gets initials on a colour from the design, not a stranger's face
// (usability test round 2: the stock faces did not match the names).
const TINTS = [['#4338ca', '#6d63e8'], ['#3730a3', '#4f46e5'], ['#5b4bd6', '#8b7ff0'], ['#2f3b9c', '#5560d6']]
export function avatarSrc(photographer) {
  if (photographer.photo) return photographer.photo
  const initials = `${photographer.firstName?.[0] ?? ''}${photographer.lastName?.[0] ?? ''}`.toUpperCase()
  const [a, b] = TINTS[hashOf(photographer.id) % TINTS.length]
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>` +
    `<stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs>` +
    `<rect width='100' height='100' fill='url(#g)'/><text x='50' y='50' dy='.35em' text-anchor='middle' fill='#fff' ` +
    `font-family='Manrope, Inter, sans-serif' font-weight='700' font-size='36'>${initials.replace(/[<>&'"]/g, '')}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function portfolioSrc(photographer, item, index, width = 800) {
  if (item.src) return item.src
  return unsplash(IDS[(hashOf(photographer.id) + index + 1) % IDS.length], width)
}
