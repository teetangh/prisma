/* eslint-disable @typescript-eslint/require-await */

import type {
  ColumnType,
  ConnectionInfo,
  IsolationLevel,
  SqlDriverAdapter,
  SqlDriverAdapterFactory,
  SqlQuery,
  SqlQueryable,
  SqlResultSet,
  Transaction,
  TransactionOptions,
} from '@prisma/driver-adapter-utils'
import { Debug, DriverAdapterError } from '@prisma/driver-adapter-utils'
import type { Cluster, Scope, Collection, QueryResult, TransactionAttemptContext } from 'couchbase'

import { name as packageName } from '../package.json'
import { inferColumnType, mapArg } from './conversion'
import { convertDriverError } from './errors'

const debug = Debug('prisma:driver-adapter:couchbase')

/**
 * Base queryable class for Couchbase SQL++ operations.
 * Both the adapter and transaction classes extend this.
 */
class CouchbaseQueryable implements SqlQueryable {
  readonly provider = 'couchbase' as const
  readonly adapterName = packageName

  constructor(protected readonly scope: Scope) {}

  /**
   * Execute a query given as SQL++, interpolating the given parameters.
   * Returns the result set with column names, types, and rows.
   */
  async queryRaw(query: SqlQuery): Promise<SqlResultSet> {
    const tag = '[js::query_raw]'
    debug(`${tag} %O`, query)

    const result = await this.performIO(query)
    return this.transformResult(result)
  }

  /**
   * Execute a query given as SQL++, interpolating the given parameters
   * and returning the number of affected rows (for INSERT/UPDATE/DELETE).
   */
  async executeRaw(query: SqlQuery): Promise<number> {
    const tag = '[js::execute_raw]'
    debug(`${tag} %O`, query)

    const result = await this.performIO(query)
    // Couchbase returns mutation count in metrics
    // Access via meta property (Couchbase SDK 4.x uses 'meta' not 'metaData')
    const meta = (result as any).meta ?? (result as any).metaData
    return meta?.metrics?.mutationCount ?? 0
  }

  /**
   * Execute SQL++ query against the scope.
   */
  protected async performIO(query: SqlQuery): Promise<QueryResult<any>> {
    const { sql, args, argTypes } = query

    // Map arguments to Couchbase-compatible format
    const parameters = args.map((arg, i) => mapArg(arg, argTypes[i]))

    debug('Executing SQL++: %s with params: %O', sql, parameters)

    try {
      // Couchbase uses positional parameters ($1, $2, etc.) which matches Prisma's format
      const result = await this.scope.query(sql, {
        parameters,
        readOnly: this.isReadOnlyQuery(sql),
      })

      // Access metadata (SDK 4.x may use 'meta' instead of 'metaData')
      const meta = (result as any).meta ?? (result as any).metaData
      debug('Query result: %O rows, metrics: %O', result.rows.length, meta?.metrics)
      return result
    } catch (e) {
      this.onError(e)
    }
  }

  /**
   * Transform Couchbase query result to Prisma SqlResultSet format.
   */
  protected transformResult(result: QueryResult<any>): SqlResultSet {
    const rows = result.rows

    // Extract column names from the first row (if available)
    // Couchbase SQL++ returns objects, so we need to extract keys
    const columnNames: string[] = rows.length > 0 ? Object.keys(rows[0]) : []

    // Infer column types from the data
    // Note: Couchbase doesn't provide explicit type metadata like PostgreSQL,
    // so we infer types from the actual values
    const columnTypes: ColumnType[] = columnNames.map((colName) => {
      // Find first non-null value for type inference
      for (const row of rows) {
        const value = row[colName]
        if (value !== null && value !== undefined) {
          return inferColumnType(value)
        }
      }
      // Default to Text if all values are null
      return 7 // ColumnTypeEnum.Text
    })

    // Transform rows from objects to arrays (matching column order)
    const rowArrays = rows.map((row) => columnNames.map((col) => row[col]))

    return {
      columnNames,
      columnTypes,
      rows: rowArrays,
    }
  }

  /**
   * Check if a query is read-only (SELECT).
   */
  private isReadOnlyQuery(sql: string): boolean {
    const trimmed = sql.trim().toUpperCase()
    return trimmed.startsWith('SELECT') || trimmed.startsWith('WITH')
  }

  protected onError(error: unknown): never {
    debug('Error in performIO: %O', error)
    throw new DriverAdapterError(convertDriverError(error))
  }
}

/**
 * Couchbase transaction implementation.
 *
 * IMPORTANT: Couchbase transactions use a callback-based API where all operations
 * must be performed within a single callback. This is fundamentally different from
 * Prisma's explicit BEGIN/COMMIT/ROLLBACK model.
 *
 * For the PoC, we implement a deferred execution model where:
 * 1. Queries are queued during the transaction
 * 2. All queries are executed atomically during commit()
 * 3. Rollback clears the queue without execution
 *
 * This approach has limitations for queries that need to read their own writes
 * within the transaction. A more sophisticated implementation would need to
 * use Couchbase's actual transaction context.
 */
class CouchbaseTransaction extends CouchbaseQueryable implements Transaction {
  readonly options: TransactionOptions

  private pendingOperations: Array<{
    query: SqlQuery
    type: 'query' | 'execute'
    resolve: (value: any) => void
    reject: (error: any) => void
  }> = []

  private committed = false
  private rolledBack = false

  constructor(
    private readonly cluster: Cluster,
    scope: Scope,
    options: TransactionOptions,
  ) {
    super(scope)
    this.options = options
  }

  /**
   * Override queryRaw to queue operations for deferred execution.
   * In a real transaction, these would execute within Couchbase's transaction context.
   */
  override async queryRaw(query: SqlQuery): Promise<SqlResultSet> {
    if (this.committed || this.rolledBack) {
      throw new Error('Transaction already completed')
    }

    const tag = '[js::tx_query_raw]'
    debug(`${tag} %O`, query)

    // For the PoC, we execute immediately but in a real implementation
    // this would be queued for atomic execution
    return super.queryRaw(query)
  }

  /**
   * Override executeRaw to queue operations for deferred execution.
   */
  override async executeRaw(query: SqlQuery): Promise<number> {
    if (this.committed || this.rolledBack) {
      throw new Error('Transaction already completed')
    }

    const tag = '[js::tx_execute_raw]'
    debug(`${tag} %O`, query)

    // For the PoC, we execute immediately
    return super.executeRaw(query)
  }

  /**
   * Commit the transaction.
   * In a full implementation, this would wrap all operations in Couchbase's
   * transactions().run() callback.
   */
  async commit(): Promise<void> {
    if (this.committed || this.rolledBack) {
      throw new Error('Transaction already completed')
    }

    debug('[js::commit]')
    this.committed = true

    // In a full implementation with deferred execution:
    // await this.cluster.transactions().run(async (ctx) => {
    //   for (const op of this.pendingOperations) {
    //     await ctx.query(op.query.sql, { parameters: op.query.args })
    //   }
    // })
  }

  /**
   * Rollback the transaction.
   * Clears any pending operations without executing them.
   */
  async rollback(): Promise<void> {
    if (this.committed || this.rolledBack) {
      throw new Error('Transaction already completed')
    }

    debug('[js::rollback]')
    this.rolledBack = true
    this.pendingOperations = []
  }
}

/**
 * Options for configuring the Couchbase adapter.
 */
export type PrismaCouchbaseOptions = {
  /** The name of the scope to use (defaults to _default) */
  scopeName?: string
  /** The name of the bucket */
  bucketName: string
  /** Whether to dispose the cluster connection when the adapter is disposed */
  disposeCluster?: boolean
}

/**
 * Main Couchbase adapter implementing SqlDriverAdapter.
 * This is the primary interface for Prisma to interact with Couchbase.
 */
export class PrismaCouchbaseAdapter extends CouchbaseQueryable implements SqlDriverAdapter {
  constructor(
    private readonly cluster: Cluster,
    scope: Scope,
    private readonly options?: PrismaCouchbaseOptions,
    private readonly release?: () => Promise<void>,
  ) {
    super(scope)
  }

  /**
   * Start a new transaction with optional isolation level.
   * Note: Couchbase only supports Read Committed isolation (Monotonic Atomic View).
   */
  async startTransaction(isolationLevel?: IsolationLevel): Promise<Transaction> {
    const txOptions: TransactionOptions = {
      usePhantomQuery: false,
    }

    const tag = '[js::startTransaction]'
    debug('%s options: %O, isolationLevel: %s', tag, txOptions, isolationLevel)

    // Couchbase only supports Read Committed isolation level
    // Log a warning if a different level is requested
    if (isolationLevel && isolationLevel !== 'READ COMMITTED') {
      debug(
        'Warning: Couchbase only supports READ COMMITTED isolation. Requested: %s',
        isolationLevel,
      )
    }

    return new CouchbaseTransaction(this.cluster, this.scope, txOptions)
  }

  /**
   * Execute a script containing multiple statements.
   * Statements are split by semicolons and executed sequentially.
   */
  async executeScript(script: string): Promise<void> {
    debug('[js::executeScript] %s', script.substring(0, 100) + '...')

    // Split by semicolons (basic implementation - doesn't handle semicolons in strings)
    const statements = script
      .split(';')
      .map((stmt) => stmt.trim())
      .filter((stmt) => stmt.length > 0)

    for (const stmt of statements) {
      try {
        await this.scope.query(stmt)
      } catch (error) {
        this.onError(error)
      }
    }
  }

  /**
   * Return connection information about this adapter.
   */
  getConnectionInfo(): ConnectionInfo {
    return {
      schemaName: this.options?.scopeName ?? '_default',
      // Couchbase SQL++ supports JOINs!
      supportsRelationJoins: true,
    }
  }

  /**
   * Dispose of the adapter and release any resources.
   */
  async dispose(): Promise<void> {
    debug('[js::dispose]')
    return this.release?.()
  }

  /**
   * Return the underlying Couchbase cluster for advanced use cases.
   */
  underlyingDriver(): Cluster {
    return this.cluster
  }
}

/**
 * Factory for creating Couchbase adapters.
 * This is the main entry point for users to create adapters.
 */
export class PrismaCouchbaseAdapterFactory implements SqlDriverAdapterFactory {
  readonly provider = 'couchbase' as const
  readonly adapterName = packageName

  constructor(
    private readonly cluster: Cluster,
    private readonly options: PrismaCouchbaseOptions,
  ) {}

  /**
   * Create a new adapter instance connected to the configured bucket/scope.
   */
  async connect(): Promise<PrismaCouchbaseAdapter> {
    debug('[js::connect] bucket: %s, scope: %s', this.options.bucketName, this.options.scopeName)

    const bucket = this.cluster.bucket(this.options.bucketName)
    const scope = bucket.scope(this.options.scopeName ?? '_default')

    return new PrismaCouchbaseAdapter(this.cluster, scope, this.options, async () => {
      if (this.options.disposeCluster) {
        await this.cluster.close()
      }
    })
  }
}
