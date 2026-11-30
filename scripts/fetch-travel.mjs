// Fills src/data/travel.json with car travel minutes between the area centres, from the OpenStreetMap
// routing service (OSRM). The site uses this table in the search; the API server refreshes it on start
// and falls back to this file when the service does not answer.
// Run: npm run data:travel

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { carTable } from '../server/maps.js'

const dir = fileURLToPath(new URL('../src/data/', import.meta.url))
const areas = JSON.parse(readFileSync(dir + 'areas.json', 'utf8'))
const table = await carTable(areas)
if (!table) {
  console.error('The routing service did not answer; travel.json is unchanged.')
  process.exit(1)
}
writeFileSync(dir + 'travel.json', JSON.stringify(table, null, 2) + '\n')
console.log('travel.json updated from OSRM:', Object.keys(table).length, 'areas')
