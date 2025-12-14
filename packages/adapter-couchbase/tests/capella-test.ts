/**
 * Manual test script for the Couchbase adapter against Capella.
 *
 * Run with:
 *   npx tsx tests/capella-test.ts
 *
 * Requires .env file with:
 *   COUCHBASE_CONNECTION_STRING
 *   COUCHBASE_USERNAME
 *   COUCHBASE_PASSWORD
 *   COUCHBASE_BUCKET
 *   COUCHBASE_SCOPE
 *
 * Uses the travel-sample dataset with inventory scope.
 */

import { config as loadEnv } from 'dotenv'
import { connect } from 'couchbase'
import { PrismaCouchbaseAdapterFactory } from '../src/couchbase'

// Load environment variables from .env file
loadEnv()

const config = {
  connectionString: process.env.COUCHBASE_CONNECTION_STRING || '',
  username: process.env.COUCHBASE_USERNAME || '',
  password: process.env.COUCHBASE_PASSWORD || '',
  bucket: process.env.COUCHBASE_BUCKET || 'travel-sample',
  scope: process.env.COUCHBASE_SCOPE || 'inventory',
}

// Validate required environment variables
if (!config.connectionString || !config.username || !config.password) {
  console.error('❌ Missing required environment variables.')
  console.error('   Please create a .env file with:')
  console.error('   - COUCHBASE_CONNECTION_STRING')
  console.error('   - COUCHBASE_USERNAME')
  console.error('   - COUCHBASE_PASSWORD')
  console.error('   See .env.example for reference.')
  process.exit(1)
}

async function main() {
  console.log('🚀 Testing Prisma Couchbase Adapter against Capella...\n')

  // Connect to Couchbase Capella
  console.log('📡 Connecting to Couchbase Capella...')
  const cluster = await connect(config.connectionString, {
    username: config.username,
    password: config.password,
    configProfile: 'wanDevelopment', // Required for Capella
  })
  console.log('✅ Connected to cluster\n')

  // Create the adapter
  const factory = new PrismaCouchbaseAdapterFactory(cluster, {
    bucketName: config.bucket,
    scopeName: config.scope,
  })

  const adapter = await factory.connect()
  console.log('✅ Adapter created')
  console.log(`   Provider: ${adapter.provider}`)
  console.log(`   Adapter name: ${adapter.adapterName}`)
  console.log(`   Connection info:`, adapter.getConnectionInfo())
  console.log()

  // Test 1: Simple SELECT query
  console.log('📋 Test 1: Simple SELECT query')
  try {
    const result = await adapter.queryRaw({
      sql: 'SELECT 1 as num, "hello" as greeting',
      args: [],
      argTypes: [],
    })
    console.log('   Column names:', result.columnNames)
    console.log('   Column types:', result.columnTypes)
    console.log('   Rows:', result.rows)
    console.log('✅ Test 1 passed\n')
  } catch (error) {
    console.error('❌ Test 1 failed:', error)
  }

  // Test 2: Query airlines from travel-sample
  console.log('📋 Test 2: Query airlines from travel-sample.inventory.airline')
  try {
    const result = await adapter.queryRaw({
      sql: `SELECT id, name, callsign, country
            FROM \`${config.bucket}\`.\`${config.scope}\`.airline
            LIMIT 5`,
      args: [],
      argTypes: [],
    })
    console.log('   Column names:', result.columnNames)
    console.log('   Row count:', result.rows.length)
    console.log('   Sample data:')
    result.rows.forEach((row, i) => {
      const obj: Record<string, unknown> = {}
      result.columnNames.forEach((col, j) => {
        obj[col] = row[j]
      })
      console.log(`     ${i + 1}.`, obj)
    })
    console.log('✅ Test 2 passed\n')
  } catch (error) {
    console.error('❌ Test 2 failed:', error)
  }

  // Test 3: Parameterized query
  console.log('📋 Test 3: Parameterized query - find airline by country')
  try {
    const result = await adapter.queryRaw({
      sql: `SELECT id, name, callsign
            FROM \`${config.bucket}\`.\`${config.scope}\`.airline
            WHERE country = $1
            LIMIT 3`,
      args: ['United States'],
      argTypes: [{ scalarType: 'string', arity: 'scalar' }],
    })
    console.log('   Searching for airlines in "United States"')
    console.log('   Row count:', result.rows.length)
    result.rows.forEach((row, i) => {
      const obj: Record<string, unknown> = {}
      result.columnNames.forEach((col, j) => {
        obj[col] = row[j]
      })
      console.log(`     ${i + 1}.`, obj)
    })
    console.log('✅ Test 3 passed\n')
  } catch (error) {
    console.error('❌ Test 3 failed:', error)
  }

  // Test 4: COUNT query
  console.log('📋 Test 4: COUNT query')
  try {
    const result = await adapter.queryRaw({
      sql: `SELECT COUNT(*) as total FROM \`${config.bucket}\`.\`${config.scope}\`.airline`,
      args: [],
      argTypes: [],
    })
    console.log('   Total airlines:', result.rows[0]?.[0])
    console.log('✅ Test 4 passed\n')
  } catch (error) {
    console.error('❌ Test 4 failed:', error)
  }

  // Test 5: JOIN query (this tests supportsRelationJoins)
  console.log('📋 Test 5: JOIN query - airlines with routes')
  try {
    const result = await adapter.queryRaw({
      sql: `SELECT a.name as airline_name, COUNT(r.id) as route_count
            FROM \`${config.bucket}\`.\`${config.scope}\`.airline a
            JOIN \`${config.bucket}\`.\`${config.scope}\`.route r
              ON a.id = r.airlineid
            GROUP BY a.name
            ORDER BY route_count DESC
            LIMIT 5`,
      args: [],
      argTypes: [],
    })
    console.log('   Top 5 airlines by route count:')
    result.rows.forEach((row, i) => {
      console.log(`     ${i + 1}. ${row[0]}: ${row[1]} routes`)
    })
    console.log('✅ Test 5 passed\n')
  } catch (error) {
    console.error('❌ Test 5 failed:', error)
  }

  // Test 6: Transaction test
  console.log('📋 Test 6: Transaction - start and commit')
  try {
    const tx = await adapter.startTransaction()
    console.log('   Transaction started')

    // Execute a read query in transaction
    const result = await tx.queryRaw({
      sql: 'SELECT 1 as test_value',
      args: [],
      argTypes: [],
    })
    console.log('   Query in transaction:', result.rows[0])

    await tx.commit()
    console.log('   Transaction committed')
    console.log('✅ Test 6 passed\n')
  } catch (error) {
    console.error('❌ Test 6 failed:', error)
  }

  // Clean up
  console.log('🧹 Cleaning up...')
  await adapter.dispose()
  await cluster.close()
  console.log('✅ Done!\n')

  console.log('=' .repeat(50))
  console.log('🎉 All tests completed!')
  console.log('=' .repeat(50))
}

main().catch(console.error)
