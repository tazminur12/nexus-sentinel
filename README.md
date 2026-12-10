# Nexus Sentinel

AI-powered dynamic banking rule enforcement engine for the **Night Watch**
mission at RUET CSE Fest 2K27 (Byte City AI Hackathon, Mission 01).

Team **Nexus-Aura**.

The service streams a simulated banking night at us — events arrive late,
twice, out of order, or never — and applies the bank's live fraud rules to
every one of them, keeping balances, holds and freezes exactly right.

## Status

**Phase 01 — Foundation.** Complete.

| Check | Result |
| --- | --- |
| `npm run build` | pass |
| `npm run lint` | pass, 0 warnings, 0 errors |
| `npm test` | pass — 5 suites, 26 tests |
| `npm run test:e2e` | pass — 1 suite, 2 tests |
| `GET /health` | `200` with `{"status":"ok"}` |

`POST /decide` is wired but intentionally unimplemented — the rule engine,
ledger, sequencer and compiler land in Phase 02. See
[`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md).

## API

### `GET /health`

Returns `{"status":"ok"}` with HTTP 200. The grader waits up to 90 seconds for
this before the first night, so cold starts are fine.

### `POST /decide`

Receives one event as JSON and returns one response as JSON. Implemented in
Phase 02.

## Getting started

```bash
npm install
cp .env.example .env      # then fill in OPENAI_API_KEY
npm run start:dev
```

The server binds `0.0.0.0` on `PORT` (default `3000`), so it is reachable from
outside the machine.

```bash
curl http://localhost:3000/health
# {"status":"ok"}
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run build` | Compile to `dist/` |
| `npm run lint` | Lint `src/` and `test/` |
| `npm test` | Unit tests |
| `npm run test:e2e` | End-to-end tests |
| `npm run test:cov` | Unit tests with coverage |
| `npm run start:dev` | Watch mode |

## Configuration

All configuration is read from the environment via `@nestjs/config`. See
[`.env.example`](.env.example) for the full list.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port to bind |
| `HOST` | `0.0.0.0` | Interface to bind |
| `NODE_ENV` | `development` | Environment name |
| `OPENAI_API_KEY` | *(empty)* | Key for rule compilation. Without it the service still starts and serves `/health`, but rulesets fail to compile with `422` |
| `OPENAI_ORGANIZATION` | *(empty)* | Optional organization id |
| `OPENAI_MODEL` | `gpt-4o-mini` | Compilation model |
| `OPENAI_TIMEOUT_MS` | `6000` | Per-call timeout, below the 8-second request budget |
| `OPENAI_MAX_RETRIES` | `1` | Retries per compilation call |

`.env` is gitignored and must never be committed. All secret-bearing files
(`.env.*`, `*.pem`, `*.key`, `secrets/`) are excluded.

Everything session-specific — the gap timeout, the hold capacity, the
accounts and their balances, the rulesets — arrives from the grader per night
and is never hardcoded.

## Architecture

A modular monolith: one NestJS process on the Fastify adapter, with
in-memory state isolated per `session_id`. No database, no Redis, no queue.

```
src/
├── config/          typed configuration
├── common/          constants, types, utilities, the exception filter
├── infrastructure/  OpenAI client, in-memory session storage
└── modules/         health, decide, validation, sessions, sequencer,
                     ledger, features, rules, compiler
```

Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the request flow, the
decision pipeline, the state model and the design decisions.

## How AI is used

AI compiles **rules only**. The bank's rules arrive as spoken English and can
be replaced mid-night; a model links each phrase to a keyword of the
published table and emits the exact rule language. The engine that runs the
compiled rules is plain deterministic code — no model ever decides an
individual transaction.

A ruleset that cannot be compiled is answered `422 COMPILATION_FAILED`, never
a guessed rule.

## Official sources

The implementation follows the official documents in `reference/`:

- `Night_Watch_Problem_Statement.pdf` — API contract, request and response
  schemas, bank mechanics, scoring, timing
- `Night_Watch_Rule_Language.pdf` — the rule language, how the desk speaks,
  and the keyword table
- `Night_Watch_Night_0.json` — the practice night (P-03) with the exact
  expected response to every delivery

Where the code and the documents disagree, the documents win.
