# Prisma Couchbase Adapter - PR Checklist

This document outlines the phased approach for making `@prisma/adapter-couchbase` a full-fledged PR for the Prisma repository.

---

## Current Status Summary

| Category | Status |
|----------|--------|
| Core Adapter Implementation | Complete |
| TypeScript Compilation | Complete |
| Basic CRUD Operations | Tested & Working |
| Nested Data (4-level deep) | Tested & Working |
| Transaction Support | Implemented (PoC level) |
| Error Mapping | Implemented |
| Unit Tests | Not Started |
| Functional Tests | Not Started |
| CI Integration | Not Started |
| Documentation | Basic README done |

---

## Phase 1: Proof of Concept (COMPLETE)

### What's Been Implemented

#### 1. Core Adapter Package (`packages/adapter-couchbase/`)

| File | Status | Description |
|------|--------|-------------|
| `src/couchbase.ts` | Complete | Main adapter with `PrismaCouchbaseAdapter`, `PrismaCouchbaseAdapterFactory`, `CouchbaseQueryable`, `CouchbaseTransaction` |
| `src/conversion.ts` | Complete | Type inference from JS values to Prisma `ColumnTypeEnum` |
| `src/errors.ts` | Complete | Error mapping from Couchbase error codes to Prisma `MappedError` |
| `src/index.ts` | Complete | Public exports |
| `package.json` | Complete | Dependencies: `couchbase`, `@prisma/driver-adapter-utils` |
| `tsconfig.json` | Complete | TypeScript configuration |
| `tsconfig.build.json` | Complete | Build configuration |
| `helpers/build.ts` | Complete | Build script using esbuild |
| `README.md` | Complete | Usage documentation |

#### 2. Core Prisma Changes

| File | Change | Status |
|------|--------|--------|
| `packages/driver-adapter-utils/src/types.ts` | Added `'couchbase'` to `Provider` type | Complete |
| `packages/driver-adapter-utils/src/types.ts` | Added `'couchbase'` to `MappedError` union type | Complete |
| `packages/driver-adapter-utils/src/types.ts` | Added `'@prisma/adapter-couchbase'` to official adapters list | Complete |
| `packages/client-engine-runtime/src/schema.ts` | Added `'couchbase'` to `SchemaProvider` type | Complete |
| `packages/client-engine-runtime/src/tracing.ts` | Added `'couchbase'` case in `providerToOtelSystem()` | Complete |
| `packages/client-engine-runtime/src/user-facing-error.ts` | Added `'couchbase'` case in error handling switches | Complete |
| `packages/migrate/src/__tests__/__helpers__/conditionalTests.ts` | Added `couchbase: true` to `allProviders` | Complete |

#### 3. Test Files Created

| File | Status | Description |
|------|--------|-------------|
| `tests/capella-test.ts` | Complete | Manual integration test against Couchbase Capella |
| `tests/crud-nested-test.ts` | Complete | Complex CRUD with 4-level nested data structures |

### What Works

- **SELECT queries** with parameterized placeholders (`$1`, `$2`)
- **INSERT operations** returning mutation count
- **UPDATE operations** including nested field updates and `ARRAY_APPEND`
- **DELETE operations** with filters
- **Nested data access** using SQL++ `UNNEST` operator
- **JOIN queries** across collections
- **COUNT aggregations**
- **Transaction** start/commit/rollback (basic implementation)
- **Error handling** with mapping to Prisma error codes
- **Connection info** reporting `supportsRelationJoins: true`

### Test Results (Against Couchbase Capella)

```
Capella Test Results:
- Test 1: Simple SELECT query                    PASSED
- Test 2: Query airlines from travel-sample      PASSED
- Test 3: Parameterized query                    PASSED
- Test 4: COUNT query                            PASSED
- Test 5: JOIN query                             PASSED
- Test 6: Transaction start/commit               PASSED

CRUD Nested Test Results (4-level deep):
- Setup: Create collection                       PASSED
- INSERT: Nested airline with routes/flights     PASSED
- READ: Query nested fields                      PASSED
- READ: UNNEST arrays                            PASSED
- UPDATE: Nested field modification              PASSED
- UPDATE: ARRAY_APPEND to nested array           PASSED
- DELETE: Remove test data                       PASSED
```

---

## Phase 2: Basic PR Ready (FUTURE WORK)

### Required Changes

#### 1. Unit Tests (`packages/adapter-couchbase/src/__tests__/`)

| File | Priority | Description |
|------|----------|-------------|
| `conversion.test.ts` | High | Test type inference for all supported types |
| `errors.test.ts` | High | Test error mapping for all Couchbase error codes |
| `couchbase.test.ts` | High | Test adapter factory, connection, basic operations |

**Reference:** See `packages/adapter-pg/src/__tests__/` for patterns.

```typescript
// Example structure for couchbase.test.ts
import { describe, expect, it, vi } from 'vitest'
import { PrismaCouchbaseAdapterFactory } from '../couchbase'

describe('PrismaCouchbaseAdapterFactory', () => {
  it('should create adapter with bucket and scope', async () => { ... })
  it('should return connection info with supportsRelationJoins', async () => { ... })
  it('should handle query errors correctly', async () => { ... })
})
```

#### 2. Add to CI Configuration (`.github/workflows/test-template.yml`)

Add Couchbase to the driver adapter unit tests matrix:

```yaml
# Around line 974-1020
driver-adapter-unit-tests:
  # ... existing config ...
  strategy:
    matrix:
      adapter:
        # ... existing adapters ...
        - name: 'adapter-couchbase'
          working-directory: packages/adapter-couchbase
```

#### 3. Add Vitest Configuration (`packages/adapter-couchbase/vitest.config.ts`)

```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    testTimeout: 60_000,
  },
})
```

#### 4. Update package.json

Add test script and vitest dependency:

```json
{
  "scripts": {
    "dev": "DEV=true tsx helpers/build.ts",
    "build": "tsx helpers/build.ts",
    "test": "vitest run"
  },
  "devDependencies": {
    "@prisma/debug": "workspace:*",
    "dotenv": "^16.3.1",
    "vitest": "^3.1.1"
  }
}
```

#### 5. Add to TypeScript Path Resolution (`tsconfig.build.bundle.json`)

In the root `tsconfig.build.bundle.json`, add path mapping:

```json
{
  "compilerOptions": {
    "paths": {
      "@prisma/adapter-couchbase": ["./packages/adapter-couchbase/src/index.ts"]
      // ... existing paths
    }
  }
}
```

---

## Phase 3: Full Integration (FUTURE WORK)

### Functional Test Integration

#### 1. Add Couchbase Provider (`packages/client/tests/functional/_utils/providers.ts`)

```typescript
export enum Providers {
  // ... existing providers
  COUCHBASE = 'couchbase',
}

export enum AdapterProviders {
  // ... existing adapters
  JS_COUCHBASE = 'js_couchbase',
}

export const adaptersForProvider = {
  // ... existing mappings
  [Providers.COUCHBASE]: [AdapterProviders.JS_COUCHBASE],
}

export const relationModesForAdapter = {
  // ... existing mappings
  [AdapterProviders.JS_COUCHBASE]: undefined,
}
```

#### 2. Add Adapter Setup (`packages/client/tests/functional/_utils/setupTestSuiteClient.ts`)

Around line 250, add:

```typescript
if (driverAdapter === AdapterProviders.JS_COUCHBASE) {
  const { connect } = require('couchbase') as typeof import('couchbase')
  const { PrismaCouchbase } = require('@prisma/adapter-couchbase') as typeof import('@prisma/adapter-couchbase')

  // Parse connection info from datasourceInfo.databaseUrl
  const cluster = await connect(connectionString, {
    username,
    password,
  })

  return {
    adapter: new PrismaCouchbase(cluster, {
      bucketName: bucket,
      scopeName: scope,
    }),
  }
}
```

#### 3. Add Couchbase-Specific Functional Tests

Create `packages/client/tests/functional/driver-adapters/couchbase-specific/`:

| Test | Description |
|------|-------------|
| `nested-documents.ts` | Test UNNEST operations for nested arrays |
| `json-operations.ts` | Test JSON path queries |
| `transaction-isolation.ts` | Verify Read Committed behavior |

#### 4. Docker Setup (`docker/docker-compose.yml`)

Add Couchbase service for local testing:

```yaml
couchbase:
  image: couchbase:enterprise-7.6.3
  ports:
    - "8091-8096:8091-8096"
    - "11210-11211:11210-11211"
  environment:
    - COUCHBASE_ADMINISTRATOR_USERNAME=Administrator
    - COUCHBASE_ADMINISTRATOR_PASSWORD=password
  volumes:
    - couchbase_data:/opt/couchbase/var
```

---

## Phase 4: Production Readiness (FUTURE WORK)

### Schema & Migrations Support

| Feature | Effort | Description |
|---------|--------|-------------|
| `prisma db pull` | Medium | Introspect Couchbase collections/scopes |
| `prisma db push` | Medium | Push schema changes to Couchbase |
| Index management | Medium | Create/drop GSI indexes |
| Collection creation | Low | CREATE COLLECTION support |

### Advanced Features

| Feature | Effort | Description |
|---------|--------|-------------|
| Full-text search | Medium | FTS index integration |
| Geospatial queries | Medium | Geo index support |
| Array operations | Low | Native array type support |
| Eventing integration | High | Change data capture |

---

## Files Changed Summary

### Phase 1 Complete - All Files Modified

#### New Package: `packages/adapter-couchbase/`

| File | Description |
|------|-------------|
| `src/couchbase.ts` | Main adapter implementation |
| `src/conversion.ts` | Type conversions |
| `src/errors.ts` | Error mapping |
| `src/index.ts` | Public exports |
| `package.json` | Package configuration |
| `tsconfig.json` | TypeScript config |
| `tsconfig.build.json` | Build config |
| `helpers/build.ts` | Build script |
| `README.md` | Documentation |
| `tests/capella-test.ts` | Manual test |
| `tests/crud-nested-test.ts` | CRUD test |
| `.env.example` | Environment template |
| `.gitignore` | Git ignore rules |

#### Modified Core Files

| File | Change |
|------|--------|
| `packages/driver-adapter-utils/src/types.ts` | Added `'couchbase'` to `Provider` type, `MappedError` union, and official adapters list |
| `packages/client-engine-runtime/src/schema.ts` | Added `'couchbase'` to `SchemaProvider` type |
| `packages/client-engine-runtime/src/tracing.ts` | Added `'couchbase'` case to `providerToOtelSystem()` switch |
| `packages/client-engine-runtime/src/user-facing-error.ts` | Added `'couchbase'` case to `getErrorCode()` and `renderErrorMessage()` switches |
| `packages/migrate/src/__tests__/__helpers__/conditionalTests.ts` | Added `couchbase: true` to `allProviders` object |

### Phase 2 Changes Required (Future)

| File | Change Type | Priority |
|------|-------------|----------|
| `packages/adapter-couchbase/src/__tests__/*.test.ts` | New Files | High |
| `packages/adapter-couchbase/vitest.config.ts` | New File | High |
| `packages/adapter-couchbase/package.json` | Modify | High |
| `.github/workflows/test-template.yml` | Modify | High |
| `tsconfig.build.bundle.json` | Modify | Medium |

### Phase 3 Changes Required (Future)

| File | Change Type | Priority |
|------|-------------|----------|
| `packages/client/tests/functional/_utils/providers.ts` | Modify | High |
| `packages/client/tests/functional/_utils/setupTestSuiteClient.ts` | Modify | High |
| `packages/client/tests/functional/driver-adapters/couchbase-specific/*` | New Files | Medium |
| `docker/docker-compose.yml` | Modify | Medium |
| `docker/README.md` | Modify | Low |

---

## Open Questions for Prisma Maintainers

### 1. Functional Test Infrastructure

Couchbase requires:
- A running Couchbase cluster (cannot use in-memory like SQLite)
- Bucket/scope/collection setup
- Authentication credentials

**Question:** How should we handle this in CI? Options:
- Docker-based Couchbase instance
- Skip Couchbase tests in standard CI, run separately
- Use Couchbase Capella (cloud) for CI tests

### 2. NoSQL-Specific Features

Couchbase supports features not in typical SQL:
- Nested documents (without separate tables)
- Array fields with `UNNEST` queries
- Flexible schema per document

**Question:** Should we document these as "advanced features" or try to map them to Prisma's type system?

### 3. Transaction Model Differences

Couchbase uses a callback-based transaction model (`cluster.transactions().run(callback)`), whereas Prisma expects explicit `startTransaction()` / `commit()` / `rollback()`. The current implementation provides a compatibility layer.

**Question:** Is the current transaction implementation acceptable, or should we explore deeper integration?

---

## How to Run Current Tests

```bash
# 1. Navigate to adapter directory
cd packages/adapter-couchbase

# 2. Create .env file with Capella credentials
cp .env.example .env
# Edit .env with your credentials

# 3. Run manual tests
npx tsx tests/capella-test.ts
npx tsx tests/crud-nested-test.ts
```

---

## References

- [Couchbase SQL++ Reference](https://docs.couchbase.com/server/current/n1ql/n1ql-language-reference/index.html)
- [Couchbase Node.js SDK](https://docs.couchbase.com/nodejs-sdk/current/hello-world/start-using-sdk.html)
- [Prisma Driver Adapter Utils](https://github.com/prisma/prisma/tree/main/packages/driver-adapter-utils)
- [Existing Adapter Examples](https://github.com/prisma/prisma/tree/main/packages/adapter-pg)
