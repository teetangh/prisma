import { Error as DriverAdapterErrorObject, MappedError } from '@prisma/driver-adapter-utils'

/**
 * Common socket/network errors.
 */
const SOCKET_ERRORS = new Set(['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT'])

/**
 * TLS-related errors.
 */
const TLS_ERRORS = new Set([
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_CRL',
  'UNABLE_TO_DECRYPT_CERT_SIGNATURE',
  'CERT_SIGNATURE_FAILURE',
  'CERT_NOT_YET_VALID',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'CERT_CHAIN_TOO_LONG',
  'CERT_REVOKED',
  'INVALID_CA',
  'CERT_UNTRUSTED',
  'CERT_REJECTED',
  'HOSTNAME_MISMATCH',
])

/**
 * Couchbase error codes.
 * See: https://docs.couchbase.com/server/current/sdk/error-codes.html
 */
const CouchbaseErrorCodes = {
  // Document errors
  DOCUMENT_NOT_FOUND: 301,
  DOCUMENT_EXISTS: 302,
  VALUE_TOO_LARGE: 303,
  DOCUMENT_LOCKED: 304,

  // Query errors
  PARSING_FAILURE: 3000,
  PLANNING_FAILURE: 4000,
  INDEX_NOT_FOUND: 4300,
  INDEX_EXISTS: 4040,

  // Authentication errors
  AUTHENTICATION_FAILURE: 6,

  // Scope/Collection errors
  SCOPE_NOT_FOUND: 1029,
  COLLECTION_NOT_FOUND: 1030,
  BUCKET_NOT_FOUND: 1023,

  // Transaction errors
  TRANSACTION_FAILED: 17,
  TRANSACTION_EXPIRED: 19,
  TRANSACTION_COMMIT_AMBIGUOUS: 18,
} as const

/**
 * Convert a Couchbase error to a Prisma driver adapter error.
 */
export function convertDriverError(error: unknown): DriverAdapterErrorObject {
  // Handle socket/network errors
  if (isSocketError(error)) {
    return mapSocketError(error)
  }

  // Handle TLS errors
  if (isTlsError(error)) {
    return {
      kind: 'TlsConnectionError',
      reason: (error as Error).message,
    }
  }

  // Handle Couchbase-specific errors
  if (isCouchbaseError(error)) {
    return {
      originalCode: String(error.code),
      originalMessage: error.message,
      ...mapCouchbaseError(error),
    }
  }

  // Handle generic errors with code property
  if (isGenericError(error)) {
    return {
      originalCode: error.code,
      originalMessage: error.message,
      ...mapGenericError(error),
    }
  }

  // Re-throw unknown errors
  throw error
}

/**
 * Map Couchbase-specific errors to Prisma MappedError format.
 */
function mapCouchbaseError(error: CouchbaseError): MappedError {
  const code = error.code

  switch (code) {
    // Authentication
    case CouchbaseErrorCodes.AUTHENTICATION_FAILURE:
      return {
        kind: 'AuthenticationFailed',
        user: extractUserFromMessage(error.message),
      }

    // Not found errors
    case CouchbaseErrorCodes.BUCKET_NOT_FOUND:
      return {
        kind: 'DatabaseDoesNotExist',
        db: extractBucketFromMessage(error.message),
      }

    case CouchbaseErrorCodes.SCOPE_NOT_FOUND:
    case CouchbaseErrorCodes.COLLECTION_NOT_FOUND:
      return {
        kind: 'TableDoesNotExist',
        table: extractCollectionFromMessage(error.message),
      }

    case CouchbaseErrorCodes.INDEX_NOT_FOUND:
      return {
        kind: 'TableDoesNotExist',
        table: extractIndexFromMessage(error.message),
      }

    // Document exists (unique constraint violation equivalent)
    case CouchbaseErrorCodes.DOCUMENT_EXISTS:
      return {
        kind: 'UniqueConstraintViolation',
        constraint: undefined,
      }

    case CouchbaseErrorCodes.DOCUMENT_NOT_FOUND:
      return {
        kind: 'couchbase',
        code,
        message: 'Document not found',
        context: error.context?.collection,
      }

    // Size limit
    case CouchbaseErrorCodes.VALUE_TOO_LARGE:
      return {
        kind: 'LengthMismatch',
        column: undefined,
      }

    // Transaction errors
    case CouchbaseErrorCodes.TRANSACTION_FAILED:
    case CouchbaseErrorCodes.TRANSACTION_EXPIRED:
      return {
        kind: 'TransactionWriteConflict',
      }

    // Query parsing/planning errors
    case CouchbaseErrorCodes.PARSING_FAILURE:
    case CouchbaseErrorCodes.PLANNING_FAILURE:
      return mapQueryError(error)

    // Index already exists
    case CouchbaseErrorCodes.INDEX_EXISTS:
      return {
        kind: 'DatabaseAlreadyExists',
        db: extractIndexFromMessage(error.message),
      }

    default:
      // Return a generic Couchbase error
      return {
        kind: 'couchbase',
        code,
        message: error.message,
        context: error.cause?.message,
      }
  }
}

/**
 * Map query-specific errors (syntax, planning, etc.).
 */
function mapQueryError(error: CouchbaseError): MappedError {
  const message = error.message.toLowerCase()

  // Try to detect specific error types from the message
  if (message.includes('column') && message.includes('not found')) {
    const column = extractColumnFromMessage(error.message)
    return {
      kind: 'ColumnNotFound',
      column,
    }
  }

  if (message.includes('keyspace') && message.includes('not found')) {
    const table = extractKeyspaceFromMessage(error.message)
    return {
      kind: 'TableDoesNotExist',
      table,
    }
  }

  // Generic query error
  return {
    kind: 'couchbase',
    code: error.code,
    message: error.message,
    context: undefined,
  }
}

/**
 * Map generic errors (errors with code but not Couchbase-specific).
 */
function mapGenericError(error: GenericError): MappedError {
  return {
    kind: 'couchbase',
    code: parseInt(error.code, 10) || 0,
    message: error.message,
    context: undefined,
  }
}

/**
 * Map socket/network errors.
 */
function mapSocketError(error: SocketError): MappedError {
  switch (error.code) {
    case 'ENOTFOUND':
    case 'ECONNREFUSED':
      return {
        kind: 'DatabaseNotReachable',
        host: error.address ?? error.hostname,
        port: error.port,
      }
    case 'ECONNRESET':
      return {
        kind: 'ConnectionClosed',
      }
    case 'ETIMEDOUT':
      return {
        kind: 'SocketTimeout',
      }
    default:
      return {
        kind: 'DatabaseNotReachable',
        host: error.address ?? error.hostname,
        port: error.port,
      }
  }
}

// Type guards and helpers

interface CouchbaseError extends Error {
  code: number
  cause?: Error
  context?: {
    bucket?: string
    scope?: string
    collection?: string
  }
}

interface GenericError extends Error {
  code: string
}

interface SocketError extends Error {
  code: 'ENOTFOUND' | 'ECONNREFUSED' | 'ECONNRESET' | 'ETIMEDOUT'
  syscall: string
  errno: number
  address?: string
  port?: number
  hostname?: string
}

function isCouchbaseError(error: unknown): error is CouchbaseError {
  return (
    error instanceof Error &&
    typeof (error as any).code === 'number' &&
    typeof error.message === 'string'
  )
}

function isGenericError(error: unknown): error is GenericError {
  return (
    error instanceof Error &&
    typeof (error as any).code === 'string' &&
    typeof error.message === 'string'
  )
}

function isSocketError(error: unknown): error is SocketError {
  return (
    error instanceof Error &&
    typeof (error as any).code === 'string' &&
    typeof (error as any).syscall === 'string' &&
    typeof (error as any).errno === 'number' &&
    SOCKET_ERRORS.has((error as any).code)
  )
}

function isTlsError(error: unknown): error is Error & { code?: string } {
  if (error instanceof Error) {
    if (typeof (error as any).code === 'string' && TLS_ERRORS.has((error as any).code)) {
      return true
    }
    // Check common TLS error messages
    if (
      error.message.includes('SSL') ||
      error.message.includes('TLS') ||
      error.message.includes('certificate')
    ) {
      return true
    }
  }
  return false
}

// Message parsing helpers

function extractUserFromMessage(message: string): string | undefined {
  const match = message.match(/user[:\s]+['"]?(\w+)['"]?/i)
  return match?.[1]
}

function extractBucketFromMessage(message: string): string | undefined {
  const match = message.match(/bucket[:\s]+['"]?(\w+)['"]?/i)
  return match?.[1]
}

function extractCollectionFromMessage(message: string): string | undefined {
  const match = message.match(/collection[:\s]+['"]?(\w+)['"]?/i)
  return match?.[1]
}

function extractIndexFromMessage(message: string): string | undefined {
  const match = message.match(/index[:\s]+['"]?(\w+)['"]?/i)
  return match?.[1]
}

function extractColumnFromMessage(message: string): string | undefined {
  const match = message.match(/column[:\s]+['"]?(\w+)['"]?/i)
  return match?.[1]
}

function extractKeyspaceFromMessage(message: string): string | undefined {
  const match = message.match(/keyspace[:\s]+['"]?([.\w]+)['"]?/i)
  return match?.[1]
}
