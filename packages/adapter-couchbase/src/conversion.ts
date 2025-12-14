import { ArgType, type ColumnType, ColumnTypeEnum } from '@prisma/driver-adapter-utils'

/**
 * Infer the Prisma column type from a JavaScript value.
 *
 * Since Couchbase SQL++ doesn't provide explicit type metadata in query results
 * (unlike PostgreSQL which provides OIDs), we infer types from the actual values.
 *
 * This is a limitation of the Couchbase adapter - type inference may not always
 * be accurate, especially for:
 * - Empty result sets (no values to infer from)
 * - Null values (default to Text)
 * - Ambiguous types (e.g., numeric strings)
 */
export function inferColumnType(value: unknown): ColumnType {
  if (value === null || value === undefined) {
    return ColumnTypeEnum.Text
  }

  const type = typeof value

  switch (type) {
    case 'boolean':
      return ColumnTypeEnum.Boolean

    case 'number': {
      // Distinguish between integers and floats
      const numValue = value as number
      if (Number.isInteger(numValue)) {
        // Check if it fits in 32 bits
        if (numValue >= -2147483648 && numValue <= 2147483647) {
          return ColumnTypeEnum.Int32
        }
        return ColumnTypeEnum.Int64
      }
      return ColumnTypeEnum.Double
    }

    case 'bigint':
      return ColumnTypeEnum.Int64

    case 'string':
      // Try to detect specific string types
      if (isUUID(value as string)) {
        return ColumnTypeEnum.Uuid
      }
      if (isISODate(value as string)) {
        return ColumnTypeEnum.DateTime
      }
      if (isDateOnly(value as string)) {
        return ColumnTypeEnum.Date
      }
      if (isTimeOnly(value as string)) {
        return ColumnTypeEnum.Time
      }
      return ColumnTypeEnum.Text

    case 'object':
      if (value instanceof Date) {
        return ColumnTypeEnum.DateTime
      }
      if (Array.isArray(value)) {
        return inferArrayColumnType(value)
      }
      if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
        return ColumnTypeEnum.Bytes
      }
      // JSON objects
      return ColumnTypeEnum.Json

    default:
      return ColumnTypeEnum.Text
  }
}

/**
 * Infer column type for array values.
 */
function inferArrayColumnType(arr: unknown[]): ColumnType {
  if (arr.length === 0) {
    return ColumnTypeEnum.TextArray
  }

  // Find first non-null element
  const firstElement = arr.find((el) => el !== null && el !== undefined)
  if (firstElement === undefined) {
    return ColumnTypeEnum.TextArray
  }

  const elementType = typeof firstElement

  switch (elementType) {
    case 'boolean':
      return ColumnTypeEnum.BooleanArray
    case 'number':
      if (Number.isInteger(firstElement)) {
        return ColumnTypeEnum.Int32Array
      }
      return ColumnTypeEnum.DoubleArray
    case 'bigint':
      return ColumnTypeEnum.Int64Array
    case 'string':
      if (isUUID(firstElement as string)) {
        return ColumnTypeEnum.UuidArray
      }
      return ColumnTypeEnum.TextArray
    case 'object':
      if (firstElement instanceof Date) {
        return ColumnTypeEnum.DateTimeArray
      }
      if (firstElement instanceof Uint8Array || Buffer.isBuffer(firstElement)) {
        return ColumnTypeEnum.BytesArray
      }
      return ColumnTypeEnum.JsonArray
    default:
      return ColumnTypeEnum.TextArray
  }
}

/**
 * Check if a string looks like a UUID.
 */
function isUUID(str: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  return uuidRegex.test(str)
}

/**
 * Check if a string looks like an ISO date-time.
 */
function isISODate(str: string): boolean {
  // ISO 8601 datetime patterns
  const isoRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/
  return isoRegex.test(str)
}

/**
 * Check if a string looks like a date only (YYYY-MM-DD).
 */
function isDateOnly(str: string): boolean {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/
  return dateRegex.test(str)
}

/**
 * Check if a string looks like a time only (HH:mm:ss).
 */
function isTimeOnly(str: string): boolean {
  const timeRegex = /^\d{2}:\d{2}:\d{2}/
  return timeRegex.test(str) && !str.includes('T') && !str.includes('-')
}

/**
 * Map a Prisma argument to a Couchbase-compatible format.
 *
 * Couchbase SQL++ is quite flexible with types, but we need to handle
 * some special cases like dates and binary data.
 */
export function mapArg<A>(arg: A | Date, argType: ArgType): null | unknown[] | string | A {
  if (arg === null) {
    return null
  }

  // Handle arrays
  if (Array.isArray(arg) && argType.arity === 'list') {
    return arg.map((value) => mapArg(value, argType))
  }

  // Convert string datetime to Date for proper handling
  if (typeof arg === 'string' && argType.scalarType === 'datetime') {
    arg = new Date(arg) as unknown as A
  }

  // Handle Date objects
  if (arg instanceof Date) {
    switch (argType.dbType) {
      case 'TIME':
      case 'TIMETZ':
        return formatTime(arg)
      case 'DATE':
        return formatDate(arg)
      default:
        return formatDateTime(arg)
    }
  }

  // Handle binary data
  if (typeof arg === 'string' && argType.scalarType === 'bytes') {
    // Couchbase can handle base64 strings directly
    return arg
  }

  if (Array.isArray(arg) && argType.scalarType === 'bytes') {
    // Convert byte array to base64 string
    return Buffer.from(arg).toString('base64')
  }

  if (ArrayBuffer.isView(arg)) {
    // Convert typed arrays to base64
    return Buffer.from(arg.buffer, arg.byteOffset, arg.byteLength).toString('base64')
  }

  return arg
}

/**
 * Format a Date as ISO datetime string.
 */
function formatDateTime(date: Date): string {
  return date.toISOString()
}

/**
 * Format a Date as date-only string (YYYY-MM-DD).
 */
function formatDate(date: Date): string {
  const pad = (n: number, z = 2) => String(n).padStart(z, '0')
  return (
    pad(date.getUTCFullYear(), 4) +
    '-' +
    pad(date.getUTCMonth() + 1) +
    '-' +
    pad(date.getUTCDate())
  )
}

/**
 * Format a Date as time-only string (HH:mm:ss.sss).
 */
function formatTime(date: Date): string {
  const pad = (n: number, z = 2) => String(n).padStart(z, '0')
  const ms = date.getUTCMilliseconds()
  return (
    pad(date.getUTCHours()) +
    ':' +
    pad(date.getUTCMinutes()) +
    ':' +
    pad(date.getUTCSeconds()) +
    (ms ? '.' + String(ms).padStart(3, '0') : '')
  )
}
