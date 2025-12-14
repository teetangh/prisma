# @prisma/adapter-couchbase

Prisma driver adapter for Couchbase using SQL++ (N1QL).

> **Note**: This is a proof-of-concept implementation. Couchbase support is experimental and not yet officially supported by Prisma.

## Overview

This adapter enables Prisma to connect to Couchbase databases using the SQL++ query language. Couchbase is uniquely positioned among NoSQL databases because SQL++ provides SQL-like query capabilities, making it potentially compatible with Prisma's driver adapter system.

## Installation

```bash
npm install @prisma/adapter-couchbase couchbase
```

## Usage

```typescript
import { connect } from 'couchbase'
import { PrismaCouchbase } from '@prisma/adapter-couchbase'
import { PrismaClient } from '@prisma/client'

// Connect to Couchbase
const cluster = await connect('couchbase://localhost', {
  username: 'Administrator',
  password: 'password',
})

// Create the adapter factory
const adapter = new PrismaCouchbase(cluster, {
  bucketName: 'my-bucket',
  scopeName: '_default', // optional, defaults to _default
  disposeCluster: true,  // optional, close cluster on dispose
})

// Create Prisma client with the adapter
const prisma = new PrismaClient({
  adapter,
})

// Use Prisma as usual
const users = await prisma.user.findMany()
```

## Data Hierarchy Mapping

| Couchbase | Prisma/Relational |
|-----------|-------------------|
| Cluster | Database Server |
| Bucket | Database |
| Scope | Schema |
| Collection | Table |
| Document | Row |

## Features

### Supported

- Basic CRUD operations (SELECT, INSERT, UPDATE, DELETE)
- Parameterized queries with `$1`, `$2` placeholders
- JOIN operations across collections
- ACID transactions (Read Committed isolation)
- Connection pooling via Couchbase SDK

### Limitations

- **Column type inference**: Couchbase doesn't provide type metadata in query results; types are inferred from values
- **Transaction API**: Couchbase uses a callback-based transaction model; this adapter provides a compatibility layer
- **Isolation levels**: Only Read Committed (Monotonic Atomic View) is supported
- **Auto-increment IDs**: Couchbase uses document keys (typically UUIDs), not auto-increment

## SQL++ Compatibility

Couchbase SQL++ is ANSI 92 compliant and supports:

- SELECT, INSERT, UPDATE, DELETE, MERGE
- JOINs (INNER, LEFT, RIGHT, CROSS)
- Subqueries
- Aggregations (GROUP BY, HAVING)
- Indexes (GSI, covering indexes)

## Requirements

- Couchbase Server 7.6+ or 8.0+
- Node.js 18+
- Couchbase Node.js SDK 4.0+

## Configuration

### Connection Options

```typescript
const adapter = new PrismaCouchbase(cluster, {
  // Required: the bucket to use
  bucketName: 'my-bucket',

  // Optional: the scope within the bucket (default: '_default')
  scopeName: 'my-scope',

  // Optional: whether to close the cluster when adapter is disposed
  disposeCluster: true,
})
```

### Couchbase Cluster Options

```typescript
const cluster = await connect('couchbase://localhost', {
  username: 'Administrator',
  password: 'password',

  // Connection timeout
  connectTimeout: 10000,

  // Query timeout
  queryTimeout: 75000,

  // TLS options
  security: {
    trustStorePath: '/path/to/ca.pem',
  },
})
```

## Known Issues

1. **Provider type**: The adapter currently masquerades as `postgres` provider because `couchbase` is not yet in Prisma's Provider type union.

2. **Transaction semantics**: Couchbase transactions use an implicit commit model. The adapter provides explicit `commit()` and `rollback()` methods for compatibility.

3. **Type inference**: Empty result sets or all-null columns may have incorrect type inference.

## Contributing

This is a proof-of-concept for potential Couchbase support in Prisma. Contributions and feedback are welcome!

## License

Apache-2.0
