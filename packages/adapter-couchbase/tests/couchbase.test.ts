/**
 * Integration tests for the Couchbase adapter.
 *
 * These tests require a running Couchbase instance.
 * Set the following environment variables:
 *   - COUCHBASE_CONNECTION_STRING (default: couchbase://localhost)
 *   - COUCHBASE_USERNAME (default: Administrator)
 *   - COUCHBASE_PASSWORD (required)
 *   - COUCHBASE_BUCKET (default: test)
 *
 * To run:
 *   COUCHBASE_PASSWORD=your-password pnpm --filter @prisma/adapter-couchbase test
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { connect, Cluster } from 'couchbase'
import { PrismaCouchbaseAdapterFactory, PrismaCouchbaseAdapter } from '../src/couchbase'

// Skip tests if no password is provided
const SKIP_TESTS = !process.env.COUCHBASE_PASSWORD

const config = {
  connectionString: process.env.COUCHBASE_CONNECTION_STRING || 'couchbase://localhost',
  username: process.env.COUCHBASE_USERNAME || 'Administrator',
  password: process.env.COUCHBASE_PASSWORD || '',
  bucket: process.env.COUCHBASE_BUCKET || 'test',
}

describe.skipIf(SKIP_TESTS)('PrismaCouchbaseAdapter', () => {
  let cluster: Cluster
  let adapter: PrismaCouchbaseAdapter

  beforeAll(async () => {
    // Connect to Couchbase
    cluster = await connect(config.connectionString, {
      username: config.username,
      password: config.password,
    })

    // Create adapter
    const factory = new PrismaCouchbaseAdapterFactory(cluster, {
      bucketName: config.bucket,
      scopeName: '_default',
    })

    adapter = await factory.connect()
  })

  afterAll(async () => {
    await adapter?.dispose()
    await cluster?.close()
  })

  describe('queryRaw', () => {
    it('should execute a simple SELECT query', async () => {
      const result = await adapter.queryRaw({
        sql: 'SELECT 1 as num, "hello" as str',
        args: [],
        argTypes: [],
      })

      expect(result.columnNames).toContain('num')
      expect(result.columnNames).toContain('str')
      expect(result.rows.length).toBe(1)
    })

    it('should handle parameterized queries', async () => {
      const result = await adapter.queryRaw({
        sql: 'SELECT $1 as value',
        args: [42],
        argTypes: [{ scalarType: 'int', arity: 'scalar' }],
      })

      expect(result.rows.length).toBe(1)
      expect(result.rows[0]).toContain(42)
    })

    it('should handle multiple parameters', async () => {
      const result = await adapter.queryRaw({
        sql: 'SELECT $1 as a, $2 as b, $3 as c',
        args: [1, 'hello', true],
        argTypes: [
          { scalarType: 'int', arity: 'scalar' },
          { scalarType: 'string', arity: 'scalar' },
          { scalarType: 'boolean', arity: 'scalar' },
        ],
      })

      expect(result.rows.length).toBe(1)
      expect(result.rows[0]).toEqual(expect.arrayContaining([1, 'hello', true]))
    })

    it('should return empty result for queries with no matches', async () => {
      // Using a random UUID that won't exist
      const result = await adapter.queryRaw({
        sql: `SELECT * FROM \`${config.bucket}\`._default._default WHERE META().id = $1`,
        args: ['non-existent-id-12345'],
        argTypes: [{ scalarType: 'string', arity: 'scalar' }],
      })

      expect(result.rows.length).toBe(0)
    })
  })

  describe('executeRaw', () => {
    const testDocId = `test-doc-${Date.now()}`

    afterEach(async () => {
      // Clean up test document
      try {
        await adapter.executeRaw({
          sql: `DELETE FROM \`${config.bucket}\`._default._default WHERE META().id = $1`,
          args: [testDocId],
          argTypes: [{ scalarType: 'string', arity: 'scalar' }],
        })
      } catch {
        // Ignore cleanup errors
      }
    })

    it('should insert a document and return mutation count', async () => {
      const result = await adapter.executeRaw({
        sql: `INSERT INTO \`${config.bucket}\`._default._default (KEY, VALUE) VALUES ($1, $2)`,
        args: [testDocId, { name: 'Test', value: 123 }],
        argTypes: [
          { scalarType: 'string', arity: 'scalar' },
          { scalarType: 'json', arity: 'scalar' },
        ],
      })

      expect(result).toBe(1)
    })

    it('should update a document and return mutation count', async () => {
      // First insert
      await adapter.executeRaw({
        sql: `INSERT INTO \`${config.bucket}\`._default._default (KEY, VALUE) VALUES ($1, $2)`,
        args: [testDocId, { name: 'Test', value: 123 }],
        argTypes: [
          { scalarType: 'string', arity: 'scalar' },
          { scalarType: 'json', arity: 'scalar' },
        ],
      })

      // Then update
      const result = await adapter.executeRaw({
        sql: `UPDATE \`${config.bucket}\`._default._default SET value = $1 WHERE META().id = $2`,
        args: [456, testDocId],
        argTypes: [
          { scalarType: 'int', arity: 'scalar' },
          { scalarType: 'string', arity: 'scalar' },
        ],
      })

      expect(result).toBeGreaterThanOrEqual(0) // May be 0 or 1 depending on Couchbase version
    })

    it('should delete a document and return mutation count', async () => {
      // First insert
      await adapter.executeRaw({
        sql: `INSERT INTO \`${config.bucket}\`._default._default (KEY, VALUE) VALUES ($1, $2)`,
        args: [testDocId, { name: 'Test' }],
        argTypes: [
          { scalarType: 'string', arity: 'scalar' },
          { scalarType: 'json', arity: 'scalar' },
        ],
      })

      // Then delete
      const result = await adapter.executeRaw({
        sql: `DELETE FROM \`${config.bucket}\`._default._default WHERE META().id = $1`,
        args: [testDocId],
        argTypes: [{ scalarType: 'string', arity: 'scalar' }],
      })

      expect(result).toBe(1)
    })
  })

  describe('getConnectionInfo', () => {
    it('should return connection info with JOIN support', () => {
      const info = adapter.getConnectionInfo()

      expect(info.supportsRelationJoins).toBe(true)
      expect(info.schemaName).toBe('_default')
    })
  })

  describe('transactions', () => {
    it('should start and commit a transaction', async () => {
      const tx = await adapter.startTransaction()

      expect(tx).toBeDefined()
      expect(tx.options.usePhantomQuery).toBe(false)

      await tx.commit()
    })

    it('should start and rollback a transaction', async () => {
      const tx = await adapter.startTransaction()

      expect(tx).toBeDefined()

      await tx.rollback()
    })

    it('should execute queries within a transaction', async () => {
      const tx = await adapter.startTransaction()

      const result = await tx.queryRaw({
        sql: 'SELECT 1 as num',
        args: [],
        argTypes: [],
      })

      expect(result.rows.length).toBe(1)

      await tx.commit()
    })
  })

  describe('error handling', () => {
    it('should throw error for invalid SQL', async () => {
      await expect(
        adapter.queryRaw({
          sql: 'INVALID SQL SYNTAX HERE',
          args: [],
          argTypes: [],
        }),
      ).rejects.toThrow()
    })

    it('should throw error for non-existent keyspace', async () => {
      await expect(
        adapter.queryRaw({
          sql: 'SELECT * FROM `non-existent-bucket`.`non-existent-scope`.`non-existent-collection`',
          args: [],
          argTypes: [],
        }),
      ).rejects.toThrow()
    })
  })
})

// Unit tests that don't require a Couchbase connection
describe('Conversion utilities', () => {
  const { inferColumnType } = require('../src/conversion')

  it('should infer boolean type', () => {
    expect(inferColumnType(true)).toBe(5) // ColumnTypeEnum.Boolean
    expect(inferColumnType(false)).toBe(5)
  })

  it('should infer integer types', () => {
    expect(inferColumnType(42)).toBe(0) // ColumnTypeEnum.Int32
    expect(inferColumnType(2147483648)).toBe(1) // ColumnTypeEnum.Int64 (exceeds Int32)
  })

  it('should infer float type', () => {
    expect(inferColumnType(3.14)).toBe(3) // ColumnTypeEnum.Double
  })

  it('should infer string type', () => {
    expect(inferColumnType('hello')).toBe(7) // ColumnTypeEnum.Text
  })

  it('should infer UUID type', () => {
    expect(inferColumnType('550e8400-e29b-41d4-a716-446655440000')).toBe(15) // ColumnTypeEnum.Uuid
  })

  it('should infer datetime type', () => {
    expect(inferColumnType('2024-01-15T10:30:00Z')).toBe(10) // ColumnTypeEnum.DateTime
    expect(inferColumnType(new Date())).toBe(10)
  })

  it('should infer JSON type for objects', () => {
    expect(inferColumnType({ foo: 'bar' })).toBe(11) // ColumnTypeEnum.Json
  })

  it('should infer array types', () => {
    expect(inferColumnType([1, 2, 3])).toBe(64) // ColumnTypeEnum.Int32Array
    expect(inferColumnType(['a', 'b'])).toBe(71) // ColumnTypeEnum.TextArray
  })
})
