/**
 * CRUD test with deeply nested data structures (3-4 levels deep).
 *
 * Run with:
 *   npx tsx tests/crud-nested-test.ts
 *
 * Requires .env file - see .env.example
 */

import { config as loadEnv } from 'dotenv'
import { connect, Cluster } from 'couchbase'
import { PrismaCouchbaseAdapterFactory, PrismaCouchbaseAdapter } from '../src/couchbase'

loadEnv()

const config = {
  connectionString: process.env.COUCHBASE_CONNECTION_STRING || '',
  username: process.env.COUCHBASE_USERNAME || '',
  password: process.env.COUCHBASE_PASSWORD || '',
  bucket: process.env.COUCHBASE_BUCKET || 'travel-sample',
  scope: process.env.COUCHBASE_SCOPE || 'inventory',
}

if (!config.connectionString || !config.username || !config.password) {
  console.error('❌ Missing required environment variables. See .env.example')
  process.exit(1)
}

// Unique ID for our test airline to avoid conflicts
const TEST_AIRLINE_ID = `test-prisma-${Date.now()}`

/**
 * Complex nested airline data structure (4 levels deep)
 *
 * Level 1: Airline
 * Level 2: headquarters, fleet[], partnerships[], operationalData
 * Level 3: headquarters.address, fleet[].specifications, partnerships[].routes[]
 * Level 4: headquarters.address.coordinates, fleet[].specifications.engine, partnerships[].routes[].stops[]
 */
const mockAirline = {
  id: TEST_AIRLINE_ID,
  type: 'airline',
  name: 'Prisma Airways International',
  iata: 'PAI',
  icao: 'PRSM',
  callsign: 'PRISMA',
  country: 'United States',
  founded: 2024,
  active: true,

  // Level 2: Headquarters with nested address
  headquarters: {
    name: 'Prisma Airways Global HQ',
    phone: '+1-555-PRISMA',
    email: 'contact@prismaairways.example',
    // Level 3: Address with nested coordinates
    address: {
      street: '123 ORM Boulevard',
      city: 'San Francisco',
      state: 'California',
      country: 'United States',
      postalCode: '94105',
      // Level 4: Geo coordinates
      coordinates: {
        latitude: 37.7749,
        longitude: -122.4194,
        altitude: 0,
        timezone: 'America/Los_Angeles',
      },
    },
    facilities: ['hangar', 'maintenance', 'training-center', 'lounge'],
  },

  // Level 2: Fleet array with nested specifications
  fleet: [
    {
      aircraftId: 'PAI-001',
      model: 'Boeing 787-9 Dreamliner',
      manufacturer: 'Boeing',
      registration: 'N-PRSM1',
      deliveryDate: '2024-01-15',
      status: 'active',
      // Level 3: Specifications with nested engine
      specifications: {
        passengerCapacity: 296,
        maxRange: 14140,
        cruisingSpeed: 903,
        wingspan: 60.1,
        length: 62.8,
        // Level 4: Engine details
        engine: {
          type: 'General Electric GEnx-1B',
          count: 2,
          thrust: 76000,
          fuelEfficiency: 0.545,
          maintenanceSchedule: {
            lastInspection: '2024-06-01',
            nextInspection: '2024-12-01',
            hoursUntilService: 2500,
          },
        },
        avionics: {
          flightManagement: 'Honeywell Pegasus',
          autopilot: 'Boeing Integrated',
          weather: 'Rockwell Collins WXR-2100',
        },
      },
      configuration: {
        firstClass: 28,
        businessClass: 48,
        premiumEconomy: 56,
        economy: 164,
      },
    },
    {
      aircraftId: 'PAI-002',
      model: 'Airbus A350-900',
      manufacturer: 'Airbus',
      registration: 'N-PRSM2',
      deliveryDate: '2024-03-20',
      status: 'active',
      specifications: {
        passengerCapacity: 325,
        maxRange: 15000,
        cruisingSpeed: 903,
        wingspan: 64.75,
        length: 66.8,
        engine: {
          type: 'Rolls-Royce Trent XWB',
          count: 2,
          thrust: 84000,
          fuelEfficiency: 0.525,
          maintenanceSchedule: {
            lastInspection: '2024-05-15',
            nextInspection: '2024-11-15',
            hoursUntilService: 3000,
          },
        },
        avionics: {
          flightManagement: 'Thales TopDeck',
          autopilot: 'Airbus AP/FD',
          weather: 'Honeywell IntuVue',
        },
      },
      configuration: {
        firstClass: 32,
        businessClass: 56,
        premiumEconomy: 48,
        economy: 189,
      },
    },
  ],

  // Level 2: Partnerships with nested routes
  partnerships: [
    {
      partnerId: 'partner-001',
      partnerName: 'Star Alliance Airways',
      partnershipType: 'codeshare',
      since: '2024-02-01',
      status: 'active',
      // Level 3: Shared routes with nested stops
      routes: [
        {
          routeId: 'PAI-SA-001',
          origin: 'SFO',
          destination: 'LHR',
          frequency: 'daily',
          // Level 4: Route stops
          stops: [
            {
              airport: 'JFK',
              layoverMinutes: 90,
              services: ['lounge-access', 'fast-track', 'meal-voucher'],
              connectionInfo: {
                terminal: 'T4',
                gate: 'B32',
                walkingTime: 15,
              },
            },
          ],
          pricing: {
            economy: { base: 450, taxes: 85, total: 535 },
            business: { base: 2200, taxes: 180, total: 2380 },
            first: { base: 5500, taxes: 350, total: 5850 },
          },
        },
        {
          routeId: 'PAI-SA-002',
          origin: 'LAX',
          destination: 'NRT',
          frequency: 'daily',
          stops: [],
          pricing: {
            economy: { base: 680, taxes: 120, total: 800 },
            business: { base: 3100, taxes: 250, total: 3350 },
            first: { base: 7200, taxes: 480, total: 7680 },
          },
        },
      ],
      benefits: ['lounge-access', 'priority-boarding', 'extra-baggage', 'mileage-earning'],
    },
    {
      partnerId: 'partner-002',
      partnerName: 'Pacific Connect Airlines',
      partnershipType: 'interline',
      since: '2024-04-15',
      status: 'active',
      routes: [
        {
          routeId: 'PAI-PC-001',
          origin: 'SFO',
          destination: 'SYD',
          frequency: '4x-weekly',
          stops: [
            {
              airport: 'HNL',
              layoverMinutes: 120,
              services: ['lounge-access', 'shower-facilities'],
              connectionInfo: {
                terminal: 'T2',
                gate: 'G15',
                walkingTime: 10,
              },
            },
            {
              airport: 'AKL',
              layoverMinutes: 180,
              services: ['lounge-access', 'hotel-voucher', 'meal-voucher'],
              connectionInfo: {
                terminal: 'International',
                gate: 'A8',
                walkingTime: 20,
              },
            },
          ],
          pricing: {
            economy: { base: 1200, taxes: 180, total: 1380 },
            business: { base: 5800, taxes: 420, total: 6220 },
            first: { base: 12000, taxes: 680, total: 12680 },
          },
        },
      ],
      benefits: ['through-checkin', 'baggage-transfer'],
    },
  ],

  // Level 2: Operational data
  operationalData: {
    hubAirports: ['SFO', 'LAX', 'JFK'],
    totalEmployees: 15000,
    annualPassengers: 25000000,
    onTimePerformance: 0.87,
    customerSatisfaction: 4.2,
    certifications: ['IATA', 'FAA-121', 'EASA', 'ISO-9001'],
    lastAuditDate: '2024-05-20',
  },

  // Metadata
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
}

async function runCRUDTests(adapter: PrismaCouchbaseAdapter) {
  const bucket = config.bucket
  const scope = config.scope

  console.log('\n' + '='.repeat(60))
  console.log('🧪 CRUD Test with Deeply Nested Data (4 Levels)')
  console.log('='.repeat(60) + '\n')

  // ==================== CREATE ====================
  console.log('📝 CREATE: Inserting mock airline with nested data...')
  console.log(`   Document ID: ${TEST_AIRLINE_ID}`)
  console.log(`   Data depth: 4 levels (airline → headquarters → address → coordinates)`)
  console.log(`   Fleet size: ${mockAirline.fleet.length} aircraft`)
  console.log(`   Partnerships: ${mockAirline.partnerships.length}`)

  try {
    // Insert using SQL++ UPSERT
    const insertResult = await adapter.executeRaw({
      sql: `UPSERT INTO \`${bucket}\`.\`${scope}\`.airline (KEY, VALUE) VALUES ($1, $2)`,
      args: [TEST_AIRLINE_ID, mockAirline],
      argTypes: [
        { scalarType: 'string', arity: 'scalar' },
        { scalarType: 'json', arity: 'scalar' },
      ],
    })
    console.log(`   ✅ INSERT successful (mutations: ${insertResult})`)
  } catch (error) {
    console.error('   ❌ INSERT failed:', error)
    throw error
  }

  // ==================== READ ====================
  console.log('\n📖 READ: Fetching the created airline...')

  try {
    // Read entire document
    const readResult = await adapter.queryRaw({
      sql: `SELECT * FROM \`${bucket}\`.\`${scope}\`.airline WHERE id = $1`,
      args: [TEST_AIRLINE_ID],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })

    if (readResult.rows.length === 0) {
      throw new Error('Document not found after insert')
    }

    console.log(`   ✅ READ successful`)
    console.log(`   Columns: ${readResult.columnNames.join(', ')}`)

    // Read nested field (Level 4 deep)
    const nestedResult = await adapter.queryRaw({
      sql: `SELECT
              name,
              headquarters.address.city as hq_city,
              headquarters.address.coordinates.latitude as lat,
              headquarters.address.coordinates.longitude as lng,
              ARRAY_LENGTH(fleet) as fleet_count,
              ARRAY_LENGTH(partnerships) as partnership_count
            FROM \`${bucket}\`.\`${scope}\`.airline
            WHERE id = $1`,
      args: [TEST_AIRLINE_ID],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })

    console.log(`   ✅ Nested field READ successful`)
    const row = nestedResult.rows[0]
    nestedResult.columnNames.forEach((col, i) => {
      console.log(`      ${col}: ${row[i]}`)
    })
  } catch (error) {
    console.error('   ❌ READ failed:', error)
    throw error
  }

  // ==================== READ: Query nested arrays ====================
  console.log('\n📖 READ: Querying nested array data (fleet specifications)...')

  try {
    const fleetResult = await adapter.queryRaw({
      sql: `SELECT f.aircraftId, f.model, f.specifications.engine.type as engine_type,
                   f.specifications.engine.thrust as thrust,
                   f.specifications.passengerCapacity as capacity
            FROM \`${bucket}\`.\`${scope}\`.airline a
            UNNEST a.fleet f
            WHERE a.id = $1`,
      args: [TEST_AIRLINE_ID],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })

    console.log(`   ✅ Fleet query successful (${fleetResult.rows.length} aircraft)`)
    fleetResult.rows.forEach((row, i) => {
      const aircraft: Record<string, unknown> = {}
      fleetResult.columnNames.forEach((col, j) => {
        aircraft[col] = row[j]
      })
      console.log(`      ${i + 1}. ${aircraft.model} (${aircraft.engine_type})`)
    })
  } catch (error) {
    console.error('   ❌ Fleet query failed:', error)
  }

  // ==================== READ: Query deeply nested route stops ====================
  console.log('\n📖 READ: Querying deeply nested route stops (Level 4)...')

  try {
    const stopsResult = await adapter.queryRaw({
      sql: `SELECT p.partnerName, r.routeId, r.origin, r.destination,
                   s.airport as stopAirport, s.layoverMinutes,
                   s.connectionInfo.terminal, s.connectionInfo.gate
            FROM \`${bucket}\`.\`${scope}\`.airline a
            UNNEST a.partnerships p
            UNNEST p.routes r
            UNNEST r.stops s
            WHERE a.id = $1`,
      args: [TEST_AIRLINE_ID],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })

    console.log(`   ✅ Route stops query successful (${stopsResult.rows.length} stops)`)
    stopsResult.rows.forEach((row) => {
      const stop: Record<string, unknown> = {}
      stopsResult.columnNames.forEach((col, j) => {
        stop[col] = row[j]
      })
      console.log(`      ${stop.origin}→${stop.stopAirport}→${stop.destination} (${stop.layoverMinutes}min layover, Terminal ${stop.terminal} Gate ${stop.gate})`)
    })
  } catch (error) {
    console.error('   ❌ Route stops query failed:', error)
  }

  // ==================== UPDATE ====================
  console.log('\n✏️  UPDATE: Modifying nested data...')

  try {
    // Update a deeply nested field (Level 4)
    const updateResult = await adapter.executeRaw({
      sql: `UPDATE \`${bucket}\`.\`${scope}\`.airline
            SET headquarters.address.coordinates.altitude = $1,
                operationalData.onTimePerformance = $2,
                fleet[0].specifications.engine.maintenanceSchedule.hoursUntilService = $3,
                updatedAt = $4
            WHERE id = $5`,
      args: [150, 0.92, 1500, new Date().toISOString(), TEST_AIRLINE_ID],
      argTypes: [
        { scalarType: 'int', arity: 'scalar' },
        { scalarType: 'float', arity: 'scalar' },
        { scalarType: 'int', arity: 'scalar' },
        { scalarType: 'string', arity: 'scalar' },
        { scalarType: 'string', arity: 'scalar' },
      ],
    })
    console.log(`   ✅ UPDATE successful (mutations: ${updateResult})`)

    // Verify the update
    const verifyResult = await adapter.queryRaw({
      sql: `SELECT
              headquarters.address.coordinates.altitude as new_altitude,
              operationalData.onTimePerformance as new_otp,
              fleet[0].specifications.engine.maintenanceSchedule.hoursUntilService as new_hours
            FROM \`${bucket}\`.\`${scope}\`.airline
            WHERE id = $1`,
      args: [TEST_AIRLINE_ID],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })

    console.log(`   ✅ UPDATE verified:`)
    const verifyRow = verifyResult.rows[0]
    verifyResult.columnNames.forEach((col, i) => {
      console.log(`      ${col}: ${verifyRow[i]}`)
    })
  } catch (error) {
    console.error('   ❌ UPDATE failed:', error)
  }

  // ==================== UPDATE: Add to nested array ====================
  console.log('\n✏️  UPDATE: Adding new aircraft to fleet array...')

  try {
    const newAircraft = {
      aircraftId: 'PAI-003',
      model: 'Boeing 777-300ER',
      manufacturer: 'Boeing',
      registration: 'N-PRSM3',
      deliveryDate: '2024-08-01',
      status: 'active',
      specifications: {
        passengerCapacity: 396,
        maxRange: 13650,
        cruisingSpeed: 905,
        wingspan: 64.8,
        length: 73.9,
        engine: {
          type: 'GE90-115B',
          count: 2,
          thrust: 115000,
          fuelEfficiency: 0.52,
          maintenanceSchedule: {
            lastInspection: '2024-08-01',
            nextInspection: '2025-02-01',
            hoursUntilService: 5000,
          },
        },
        avionics: {
          flightManagement: 'Honeywell FMS',
          autopilot: 'Boeing Integrated',
          weather: 'Collins WXR-2100',
        },
      },
      configuration: {
        firstClass: 8,
        businessClass: 52,
        premiumEconomy: 66,
        economy: 270,
      },
    }

    const arrayUpdateResult = await adapter.executeRaw({
      sql: `UPDATE \`${bucket}\`.\`${scope}\`.airline
            SET fleet = ARRAY_APPEND(fleet, $1)
            WHERE id = $2`,
      args: [newAircraft, TEST_AIRLINE_ID],
      argTypes: [
        { scalarType: 'json', arity: 'scalar' },
        { scalarType: 'string', arity: 'scalar' },
      ],
    })
    console.log(`   ✅ Array UPDATE successful (mutations: ${arrayUpdateResult})`)

    // Verify fleet count
    const fleetCountResult = await adapter.queryRaw({
      sql: `SELECT ARRAY_LENGTH(fleet) as fleet_count FROM \`${bucket}\`.\`${scope}\`.airline WHERE id = $1`,
      args: [TEST_AIRLINE_ID],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })
    console.log(`   ✅ New fleet count: ${fleetCountResult.rows[0][0]}`)
  } catch (error) {
    console.error('   ❌ Array UPDATE failed:', error)
  }

  // ==================== DELETE ====================
  console.log('\n🗑️  DELETE: Removing the test airline...')

  try {
    const deleteResult = await adapter.executeRaw({
      sql: `DELETE FROM \`${bucket}\`.\`${scope}\`.airline WHERE id = $1`,
      args: [TEST_AIRLINE_ID],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })
    console.log(`   ✅ DELETE successful (mutations: ${deleteResult})`)

    // Verify deletion
    const verifyDeleteResult = await adapter.queryRaw({
      sql: `SELECT COUNT(*) as count FROM \`${bucket}\`.\`${scope}\`.airline WHERE id = $1`,
      args: [TEST_AIRLINE_ID],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })
    const count = verifyDeleteResult.rows[0][0]
    if (count === 0) {
      console.log(`   ✅ DELETE verified: document no longer exists`)
    } else {
      console.log(`   ⚠️  Document still exists (count: ${count})`)
    }
  } catch (error) {
    console.error('   ❌ DELETE failed:', error)
  }

  console.log('\n' + '='.repeat(60))
  console.log('🎉 CRUD Tests Complete!')
  console.log('='.repeat(60) + '\n')
}

async function main() {
  console.log('🚀 Prisma Couchbase Adapter - CRUD Test with Nested Data\n')

  // Connect to Couchbase Capella
  console.log('📡 Connecting to Couchbase...')
  const cluster = await connect(config.connectionString, {
    username: config.username,
    password: config.password,
    configProfile: 'wanDevelopment',
  })
  console.log('✅ Connected\n')

  // Create adapter
  const factory = new PrismaCouchbaseAdapterFactory(cluster, {
    bucketName: config.bucket,
    scopeName: config.scope,
  })
  const adapter = await factory.connect()

  try {
    await runCRUDTests(adapter)
  } finally {
    // Cleanup
    await adapter.dispose()
    await cluster.close()
  }
}

main().catch((error) => {
  console.error('❌ Test failed:', error)
  process.exit(1)
})
