# Storage & Session Interfaces (Phase 03)

This document describes the in-memory session storage and lifecycle interfaces implemented in Phase 03 under `src/infrastructure/storage/` and `src/modules/sessions/`, conforming to the frozen Phase 02 contracts in `src/common/types/session.types.ts` and `src/common/contracts/services.ts`.

---

## 1. Architectural Invariants

1. **In-Memory `Map` Storage Only:** No Prisma, PostgreSQL, SQLite, Redis, BullMQ, or external database is used.
2. **Complete Session Isolation:** Every `session_id` owns an independent `SessionState` inside `StorageService`. No state, account, balance, ruleset, hold, fraud payee, or history leaks between sessions.
3. **No Arbitrary Eviction:** Sessions are never evicted by TTL or LRU during evaluation. Calling `SessionsService.end(sessionId)` marks `ended = true` while retaining history, holds, and cached HTTP responses for deterministic duplicate replay and late/stale sequence detection.
4. **Ledger Owns Financial Mutations:** Neither `StorageService` nor `SessionsService` debits, credits, holds, releases, captures, or freezes accounts. `LedgerService` (Phase 07) is the sole owner of financial mutations on `SessionState`.
5. **Defensive Isolation & Immutability:**
   - `SESSION_START.config` is deep-cloned and recursively frozen on session creation (`cloneSessionConfig`).
   - `SessionSnapshot` returned to the feature/rule engines is a point-in-time frozen copy (`toSessionSnapshot`) whose `Map`, `Set`, `history`, `accounts`, `holds`, and `config` cannot be mutated at runtime.

---

## 2. Per-Session State Model (`SessionState` & `SessionSnapshot`)

Defined in [session.types.ts](file:///d:/Projects/nexus-sentinel/src/common/types/session.types.ts):

| Field | Type | Purpose (PS / RL) |
| --- | --- | --- |
| `session_id` | `string` | Unique simulated night identifier (PS §5, §7.2). |
| `config` | `SessionConfig` | Deep-cloned frozen `night_start`, `night_end`, `hold_capacity_per_hour`, `gap_timeout_ms`, `accounts`, `rules` (PS §7.7). |
| `accounts` | `Map<string, AccountState>` | Opening account registry (`account_id`, `customer_id`, available `balance`, `frozen: false`) (PS §10.1, §10.5). |
| `compiled_rules` | `CompiledRuleset \| null` | Active compiled ruleset, or `null` after a failed `SESSION_START` compilation (RL §1.8). |
| `history` | `Event[]` | Valid, non-duplicate, non-abandoned processed events in ascending `seq` order (RL §1.6). |
| `next_expected_seq` | `number` | Expected next sequence position (starts at `1`, PS §6). |
| `abandoned_seqs` | `Set<number>` | Sequence numbers skipped on `gap_timeout_ms` expiry (`409 STALE_SEQ`, PS §6.2, §8.4). |
| `responses` | `Map<number, CachedResponse>` | Cached `{ status, body, payload_hash }` by `seq` for idempotent duplicate replay, including `422` (PS §6, RL §1.8). |
| `pending` | `Map<number, PendingDelivery>` | Out-of-order buffered arrivals (`seq > next_expected_seq`, PS §6). |
| `holds` | `Map<number, HoldRecord>` | Held transactions keyed by originating `seq` (`OPEN` / `CAPTURED` / `RELEASED`, PS §10.3–§10.4). |
| `hold_counts` | `Map<string, number>` | Final `HOLD` count per Dhaka `YYYY-MM-DDTHH` hour bucket (PS §10.3). |
| `fraud_payees` | `Set<string>` | Confirmed fraud `counterparty.account_id` set populated by `ANALYST_VERDICT` `FRAUD` (PS §10.4). |
| `ended` | `boolean` | Set to `true` when `SESSION_END` completes (PS §6). |

`SessionSnapshot` exposes read-only point-in-time projections of `session_id`, `config`, `accounts`, `compiled_rules`, `history`, `holds`, `fraud_payees`, `next_expected_seq`, and `ended`.

---

## 3. Storage Helpers (`src/infrastructure/storage/session.store.ts`)

| Function | Signature & Behavior |
| --- | --- |
| `createSessionState` | `(sessionId: string, config: SessionConfig) => SessionState` — Deep-clones & freezes `config`, initializes `accounts` with opening balances and `frozen: false`, sets `compiled_rules: null`, `next_expected_seq: 1`, `ended: false`, and empty collections. |
| `toSessionSnapshot` | `(state: SessionState) => SessionSnapshot` — Builds an immutable point-in-time snapshot with frozen `ReadonlyMap` / `ReadonlySet` / `readonly Event[]` copies so later state changes or caller mutation attempts cannot leak. |
| `cloneSessionConfig` | `(config: SessionConfig) => SessionConfig` — Deep-clones `SessionConfig` including `accounts` and `rules`. |
| `createFallbackRuleset` | `(config: SessionConfig) => CompiledRuleset` — Builds the RL §1.8 fallback ruleset (`{ version: config.rules.version, default: config.rules.default, rules: [] }`) used when `SESSION_START` compilation fails (`compiled_rules === null`). |
| `findEventInHistoryBySeq` | `(history: readonly Event[], seq: number) => Event \| undefined` — Binary search over ascending-`seq` `history` using `Math.floor((low + high) / 2)`. |
| `freezeClone` | `<T>(value: T) => T` — Deep-clones via `structuredClone` and recursively freezes plain objects/arrays. |

---

## 4. `StorageService` (`src/infrastructure/storage/storage.service.ts`)

Implements `StorageServiceContract` as an injectable Nest singleton backed by `private readonly sessions = new Map<string, SessionState>()`.

| Method | Signature | Behavior |
| --- | --- | --- |
| `get` | `(sessionId: string) => SessionState \| undefined` | Returns the mutable `SessionState` for `sessionId`, or `undefined`. |
| `create` | `(sessionId: string, initial: SessionState) => SessionState` | Registers `initial` under `sessionId`. Throws if `sessionId` is empty, `initial.session_id !== sessionId`, or `sessionId` already exists (without modifying existing state). |
| `has` | `(sessionId: string) => boolean` | Returns `true` if `sessionId` is registered. |
| `remove` | `(sessionId: string) => void` | Explicit removal for tests/manual cleanup only; never called automatically. |
| `size` | `readonly size: number` | Returns the number of registered sessions. |
| `keys` | `() => readonly string[]` | Returns a frozen array of registered `session_id` keys. |

---

## 5. `SessionsService` (`src/modules/sessions/sessions.service.ts`)

Implements `SessionsServiceContract` and injects `StorageService`.

### Lifecycle & Ruleset Methods

| Method | Signature | Behavior |
| --- | --- | --- |
| `create` | `(sessionId: string, config: SessionConfig) => SessionState` | Validates non-empty `sessionId` and uniqueness; throws `ApiError('INVALID_FIELD', 400)` if invalid or duplicate (without altering the existing session). Initializes state via `createSessionState`. |
| `get` | `(sessionId: string) => SessionState \| undefined` | Returns the mutable `SessionState` for Sequencer/Ledger. |
| `snapshot` | `(sessionId: string) => SessionSnapshot \| undefined` | Returns an immutable point-in-time `SessionSnapshot` for Features/Rules. |
| `end` | `(sessionId: string) => void` | Sets `state.ended = true` without deleting session state. Throws `ApiError('UNKNOWN_SESSION', 400)` if unknown. |
| `has` | `(sessionId: string) => boolean` | Delegates to `StorageService.has`. |
| `setCompiledRules` | `(sessionId: string, ruleset: CompiledRuleset) => void` | Atomically stores a frozen clone of `ruleset` on `state.compiled_rules` while retaining all history and banking state. Throws `ApiError('UNKNOWN_SESSION', 400)` if unknown. |
| `getEffectiveRuleset` | `(sessionId: string) => CompiledRuleset \| undefined` | Returns `state.compiled_rules`, or `createFallbackRuleset(state.config)` when `compiled_rules === null` (RL §1.8 failed `SESSION_START` semantics). |
| `getActiveRulesetVersion` | `(sessionId: string) => string \| undefined` | Returns `state.compiled_rules?.version ?? state.config.rules.version`. |

### History & Read-Only Lookup Methods

| Method | Signature | Behavior |
| --- | --- | --- |
| `appendHistory` | `(sessionId: string, event: Event) => boolean` | Appends a frozen clone of a valid processed event in ascending `seq` order. Skips (`false`) if `seq` is already in `history` or `abandoned_seqs`. Throws on cross-session event or `seq < lastSeq`. |
| `getHistory` | `(sessionId: string) => readonly Event[] \| undefined` | Returns a frozen read-only array of processed events in `seq` order for the feature engine. |
| `getEventBySeq` | `(sessionId: string, seq: number) => Readonly<Event> \| undefined` | Binary-searches `history` by `seq` (supports `ANALYST_VERDICT` `ref_seq` lookup across any processed event, held or not). |
| `getAccount` | `(sessionId: string, accountId: string) => Readonly<AccountState> \| undefined` | Returns a frozen copy of `AccountState`, or `undefined`. |
| `hasAccount` | `(sessionId: string, accountId: string) => boolean` | Returns `true` if `accountId` is declared in the session's config. |
| `getAccountByCustomerId` | `(sessionId: string, customerId: string) => Readonly<AccountState> \| undefined` | Returns a frozen copy of the customer's single account (PS §7.5), or `undefined`. |
| `getHold` | `(sessionId: string, seq: number) => Readonly<HoldRecord> \| undefined` | Returns a frozen copy of the `HoldRecord` for `seq`, or `undefined`. |
| `getHoldCount` | `(sessionId: string, hourBucket: string) => number \| undefined` | Returns final HOLD count for the Dhaka `YYYY-MM-DDTHH` bucket (`0` if none, `undefined` if unknown session). |
| `isConfirmedFraudPayee` | `(sessionId: string, counterpartyAccountId: string) => boolean` | Returns `true` if `counterpartyAccountId` is in `fraud_payees`. |
| `getCachedResponse` | `(sessionId: string, seq: number) => Readonly<CachedResponse> \| undefined` | Returns a frozen clone of the cached HTTP response for `seq`, or `undefined`. |
