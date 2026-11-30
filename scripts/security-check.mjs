// Security checks against a running API with a fresh test database.
// Run: DB_PATH=/tmp/pbs-test.sqlite PORT=8788 npm run server   (in another terminal), then
//      API=http://127.0.0.1:8788 npm run test:security
// Do not run it against the live server: it creates accounts and locks one by wrong passwords.

const U = process.env.API || 'http://127.0.0.1:8788'
const O = 'http://localhost:5174'
let pass = 0, failN = 0
const call = async (m, p, body, { tok, origin = O, type = 'application/json', raw } = {}) => {
  const t0 = Date.now()
  const r = await fetch(U + p, { method: m, headers: { 'Content-Type': type, Origin: origin, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: raw ?? (body && JSON.stringify(body)) })
  return { status: r.status, h: r.headers, data: await r.json().catch(() => null), ms: Date.now() - t0 }
}
const expect = (name, cond, info = '') => { cond ? pass++ : failN++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${info}`) }
const run = `${Date.now()}`.slice(-6)

let r = await call('POST', '/api/photographers/p01/week', { from: '2026-11-20', duration: 60, area: 'podil', step: 0 })
expect('step 0 refused (used to hang the server)', r.status === 400, r.status)
r = await call('GET', '/api/health'); expect('server still alive', r.status === 200)
r = await call('POST', '/api/search', { styles: ['portrait'], area: 'podil', date: '2026-11-20', start: 840, duration: 999999, budget: 1500 })
expect('huge duration refused', r.status === 400)
r = await call('POST', '/api/search', { styles: ['<script>'], area: 'podil', date: '2026-11-20', start: 840, duration: 90, budget: 1500 })
expect('unknown style refused', r.status === 400)
r = await call('POST', '/api/search', { styles: ['portrait'], area: "podil' OR 1=1 --", date: '2026-11-20', start: 840, duration: 90, budget: 1500 })
expect('SQL-like area refused', r.status === 400)
r = await call('POST', '/api/search', {}, { origin: 'https://evil.example' })
expect('other website refused', r.status === 403 && !r.h.get('access-control-allow-origin'))
r = await call('GET', '/api/health')
expect('security headers', r.h.get('x-content-type-options') === 'nosniff' && r.h.get('cache-control') === 'no-store' && r.h.get('x-frame-options') === 'DENY')
r = await call('POST', '/api/auth/login', null, { type: 'text/plain', raw: 'x' }); expect('non-JSON refused', r.status === 415)
r = await call('POST', '/api/search', null, { raw: 'x'.repeat(40_000) }); expect('large body refused', r.status === 413)
r = await call('POST', '/api/search', null, { raw: '[1,2]' }); expect('JSON array refused', r.status === 400)

const base = { role: 'client', firstName: 'Test', lastName: 'User', phone: '+380670000000', password: 'demo-pass-123' }
r = await call('POST', '/api/auth/signup', { ...base, email: 'a@b.c', firstName: 'x'.repeat(500) }); expect('long name refused', r.status === 400)
r = await call('POST', '/api/auth/signup', { ...base, email: 'a@b.c', role: 'team' }); expect('cannot sign up as team', r.status === 400)
r = await call('POST', '/api/auth/signup', { ...base, email: 'a@b.c', password: 'x'.repeat(5000) }); expect('huge password refused', r.status === 400)
const victim = `victim${run}@example.test`
r = await call('POST', '/api/auth/signup', { ...base, email: victim.replace('victim', 'Victim') }); expect('valid signup ok', r.status === 200)
const victimTok = r.data?.token
r = await call('POST', '/api/auth/signup', { ...base, email: victim }); expect('duplicate email (any case) refused', r.status === 409)

const codes = []
for (let i = 0; i < 10; i++) codes.push((await call('POST', '/api/auth/login', { email: victim, password: 'guess' + i })).status)
expect('brute force locked after 8 tries', codes.slice(0, 8).every((c) => c === 401) && codes.slice(8).every((c) => c === 429), codes.join(','))
const t1 = (await call('POST', '/api/auth/login', { email: `nobody${run}@example.test`, password: 'x' })).ms
const t2 = (await call('POST', '/api/auth/login', { email: `other${run}@example.test`, password: 'x' })).ms
expect('login timing does not reveal accounts', Math.abs(t1 - t2) < 60, `${t1}ms vs ${t2}ms`)

r = await call('GET', '/api/photographers/p01/events', null, { tok: 'A'.repeat(43) }); expect('fake token refused', r.status === 401)
r = await call('GET', '/api/photographers/p01/events', null, { tok: "x' OR '1'='1" }); expect('injected token refused', r.status === 401)
r = await call('PUT', '/api/photographers/p01/rules', { rules: {} }, { tok: victimTok }); expect('client cannot edit rules', r.status === 403)
r = await call('GET', '/api/photographers/p01/events', null, { tok: victimTok }); expect('client cannot read calendar', r.status === 403)

const ph = await call('POST', '/api/auth/signup', { ...base, role: 'photographer', email: `ph${run}@example.test` })
const pid = ph.data.user.photographerId, ptok = ph.data.token
const img = 'data:image/png;base64,iVBORw0KGgo='
const prof = { firstName: 'P', lastName: 'H', about: '', skills: [], gear: [], photo: null, portfolio: [{ id: 'a', src: img }, { id: 'b', src: img }, { id: 'c', src: img }] }
r = await call('PUT', `/api/photographers/${pid}/profile`, { ...prof, photo: 'javascript:alert(1)' }, { tok: ptok }); expect('javascript: photo refused', r.status === 400)
r = await call('PUT', `/api/photographers/${pid}/profile`, { ...prof, photo: 'data:image/svg+xml;base64,PHN2Zz4=' }, { tok: ptok }); expect('SVG photo refused', r.status === 400)
r = await call('PUT', `/api/photographers/${pid}/profile`, { ...prof, photo: 'https://evil.example/x.png' }, { tok: ptok }); expect('foreign image URL refused', r.status === 400)
r = await call('PUT', `/api/photographers/${pid}/profile`, { ...prof, about: '<img src=x onerror=alert(1)>' }, { tok: ptok }); expect('HTML in about stays plain text', r.status === 200 && r.data.about.startsWith('<img'))
r = await call('PUT', `/api/photographers/${pid}/profile`, prof, { tok: ptok }); expect('valid profile ok', r.status === 200)
r = await call('PUT', `/api/photographers/${pid}/rules`, { rules: { breakMin: 30, minShoot: 30, maxShoot: 120, maxPerDay: 480, maxTravelMin: 40, __proto__: { admin: true } }, pricePerHour: 1000, styles: ['portrait'], homeArea: 'podil' }, { tok: ptok })
expect('unknown keys dropped', r.status === 200 && Object.keys(r.data.rules).sort().join() === 'breakMin,maxPerDay,maxShoot,maxTravelMin,minShoot,transport')
r = await call('PUT', `/api/photographers/${pid}/rules`, { rules: { breakMin: 7, minShoot: 30, maxShoot: 120, maxPerDay: 480, maxTravelMin: 40 }, pricePerHour: 1000, styles: ['portrait'], homeArea: 'podil' }, { tok: ptok })
expect('bad break refused', r.status === 400)

r = await call('POST', '/api/bookings', { photographerId: 'p02', date: '2026-11-27', start: 600, duration: 60, area: 'center', address: 'Khreshchatyk 1', clientName: 'V', total: 1, deposit: 0 }, { tok: victimTok })
expect('price set by the server', r.status === 200 && r.data.total === 1400, r.data?.total)
const bid = r.data?.id
r = await call('GET', `/api/bookings/${bid}`, null, { tok: ptok }); expect('other user cannot read booking', r.status === 404)
r = await call('GET', `/api/bookings/${bid}`); expect('no login cannot read booking', r.status === 401)

console.log(`\n${pass} passed, ${failN} failed`)
process.exit(failN ? 1 : 0)
