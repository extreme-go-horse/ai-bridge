# ai-bridge v1 Design Spec

Date: 2026-03-29
Issue: https://github.com/extreme-go-horse/ai-bridge/issues/1
Status: Approved (team lead decision — architecture pre-decided by orchestrator)

---

## Overview

A local MCP server (stdio transport) that exposes a stable contract for invoking AI CLI tools. v1 ships two backends: `codex` and `claude`. Replaces the fragile `xgh:codex-driver` Bash wrapper with structured request/response, audit trail, and timeout handling.

```
Claude Code (MCP client)
  -> ai-bridge (MCP server, stdio)
    -> Backend: codex | claude
    -> Audit: ~/.ai-bridge/audit/{date}/{correlation_id}.jsonl
```

---

## 1. File/Module Structure

```
src/
  index.ts              # Entry point: spawn MCP server on stdio
  server.ts             # McpServer setup, tool registration, session store
  types.ts              # Shared domain types
  session-store.ts      # In-memory Map: correlation_id -> SessionEntry
  util/
    execute.ts          # executeWithTimeout() — shared process runner
    correlation.ts      # generateCorrelationId() — UUID v4
  backends/
    base.ts             # Backend interface
    codex.ts            # Codex CLI backend
    claude.ts           # Claude CLI backend
    registry.ts         # BackendRegistry: name -> Backend
  tools/
    run.ts              # bridge.run handler
    status.ts           # bridge.status handler
    list-sessions.ts    # bridge.list_sessions handler
    read-log.ts         # bridge.read_log handler
  audit/
    logger.ts           # AuditLogger: write request/response JSONL
  config/
    loader.ts           # Load + validate YAML config
    defaults.ts         # Default config values
    types.ts            # Config schema types

tests/
  unit/
    backends/
      codex.test.ts
    audit/
      logger.test.ts
    config/
      loader.test.ts
    util/
      execute.test.ts
  integration/
    bridge.test.ts      # Full MCP round-trip with mock backend

docs/
  superpowers/
    specs/
      2026-03-29-ai-bridge-v1-design.md
```

**Rationale:** Each file has a single responsibility. Tools are separated from the server to keep `server.ts` thin (registration only). `util/execute.ts` centralizes all process management so backends stay focused on arg construction and output parsing.

---

## 2. Backend Abstraction

**Design: Interface + shared utility**

Backends implement the `Backend` interface. Process execution (spawn, timeout, kill) lives in `util/execute.ts`. Backends only handle CLI-specific arg construction and output parsing.

```typescript
// src/backends/base.ts
export interface Backend {
  readonly name: string
  run(req: RunRequest): Promise<RunResult>
  isAvailable(): Promise<boolean>
}

// src/util/execute.ts
export interface ExecOptions {
  binary: string
  args: string[]
  cwd: string
  timeout_ms: number
  correlation_id: string
  env?: NodeJS.ProcessEnv
}

export interface ExecResult {
  stdout: string
  stderr: string
  exit_code: number
  duration_ms: number
  timed_out: boolean
}

export async function executeWithTimeout(opts: ExecOptions): Promise<ExecResult>
```

Each backend (e.g., `codex.ts`) implements:
- `buildArgs(req: RunRequest): string[]` — maps task + mode to CLI flags
- `parseOutput(result: ExecResult, req: RunRequest): RunResult` — parses stdout to summary + artifacts

The `codex` backend maps `mode` to CLI subcommand:
- `review` -> `codex review --full-auto`
- `edit` -> `codex exec --full-auto`
- `analysis` -> `codex exec --full-auto`

The `claude` backend uses `claude --print` for all modes.

---

## 3. Timeout + Error Handling

**Process management in `executeWithTimeout`:**

1. Spawn process with `child_process.spawn`
2. Start `setTimeout(timeout_ms)` simultaneously
3. On timeout: call `process.kill('SIGTERM')`, set `timed_out: true`
4. Collect stdout/stderr as buffers
5. Return `ExecResult` regardless of outcome

**Status mapping in backends:**

| Condition | RunResult.status |
|-----------|-----------------|
| exit_code === 0 | `ok` |
| timed_out === true | `timeout` |
| spawn ENOENT | `error` (fast fail, never spawned) |
| exit_code !== 0 | `error` |

**Error summary rules:**
- `error`: `stderr` if non-empty, else `"Process exited with code {N}"`
- `timeout`: `"Execution timed out after {N}ms"`
- If stdout has partial content on error, include it in `summary` prefixed with `"[partial] "`

**Audit log always written**, even on error/timeout. Invariant: the audit trail is complete regardless of outcome.

**No automatic retry in v1.** Retries must create a new `correlation_id`.

**Backend availability check:** `isAvailable()` runs `which <binary>` with a 5s timeout. MCP server startup logs a warning if a registered backend is unavailable, but does not fail.

---

## 4. Audit JSONL Schema

Each execution writes one file: `~/.ai-bridge/audit/{YYYY-MM-DD}/{correlation_id}.jsonl`

The file contains exactly two newline-delimited JSON entries:

```jsonl
{"type":"request","v":1,"correlation_id":"550e8400-e29b-...","timestamp":"2026-03-29T12:00:00.000Z","target":"codex","task":"Review auth.ts for security issues","context":{"working_dir":"/repo","files":["src/auth.ts"],"mode":"review"},"timeout_ms":300000}
{"type":"response","v":1,"correlation_id":"550e8400-e29b-...","timestamp":"2026-03-29T12:01:30.000Z","status":"ok","summary":"Found 2 issues: SQL injection at line 42","duration_ms":90234,"artifacts":[],"error":null}
```

**Schema fields:**

Request entry:
- `type: "request"` — discriminator
- `v: 1` — schema version (for future migration)
- `correlation_id: string` — UUID v4
- `timestamp: string` — ISO 8601 UTC, millisecond precision
- `target: string` — backend name
- `task: string` — raw task string
- `context: { working_dir, files, mode }` — execution context
- `timeout_ms: number`

Response entry:
- `type: "response"` — discriminator
- `v: 1`
- `correlation_id: string` — same as request
- `timestamp: string` — ISO 8601 UTC, completion time
- `status: "ok" | "error" | "timeout"`
- `summary: string` — human-readable result
- `duration_ms: number` — wall clock from spawn to exit
- `artifacts: string[]` — file paths produced (v1: always empty)
- `error: { code: string, message: string } | null`

**AuditLogger API:**

```typescript
class AuditLogger {
  constructor(private auditDir: string) {}
  async logRequest(req: AuditRequestEntry): Promise<string> // returns file path
  async logResponse(filePath: string, res: AuditResponseEntry): Promise<void>
}
```

Request log written first (returns path), then response appended. Ensures partial audit trails exist even if bridge crashes mid-execution.

---

## 5. Testing Strategy

**Framework:** Vitest (fast, ESM-native)

**Unit tests** (no real CLIs, no real filesystem):

| File | What it tests |
|------|--------------|
| `backends/codex.test.ts` | `buildArgs()` per mode; `parseOutput()` for ok/error/timeout; ENOENT handling |
| `backends/claude.test.ts` | Same pattern for `claude --print` invocations |
| `audit/logger.test.ts` | JSONL written correctly; response appended; lines are valid JSON |
| `config/loader.test.ts` | Valid YAML loads; missing fields use defaults; invalid YAML throws |
| `util/execute.test.ts` | Timeout kills process; stdout/stderr captured; exit code passed through |

**Mocking strategy:** `vi.mock('child_process')` for all backend/execute tests. No real binaries in unit tests.

**Integration tests** (`tests/integration/bridge.test.ts`):

- Start real MCP server in-process using `@modelcontextprotocol/sdk` test utilities
- Use a `MockBackend` (in-memory) — no real Codex or Claude
- Test full round-trip: `bridge.run` -> session stored -> audit file written -> `bridge.status` returns correct state
- Test `bridge.list_sessions` returns the session
- Test `bridge.read_log` returns correct JSONL lines

**CI guard:** Real backend tests (calling actual binaries) only run when `RUN_E2E=true`.

---

## 6. Config YAML Schema

Location: `~/.ai-bridge/config.yaml` (overridable via `AI_BRIDGE_CONFIG` env var)

```yaml
backends:
  codex:
    binary: codex
    timeout_ms: 300000
  claude:
    binary: claude
    timeout_ms: 120000

audit:
  dir: ~/.ai-bridge/audit
  retention_days: 30
```

All fields optional — defaults applied by `config/defaults.ts`.

---

## 7. MCP Tool Signatures

### `bridge.run`
Input: `{ target, task, context?: { working_dir?, files?, mode? }, timeout_ms?, correlation_id? }`
- If `correlation_id` omitted: auto-generate UUID v4
- If `timeout_ms` omitted: use backend default from config
- Returns: `{ correlation_id, status, summary, artifacts, logs_ref }`
- `logs_ref` = relative path from audit dir, e.g., `2026-03-29/550e8400.jsonl`

### `bridge.status`
Input: `{ correlation_id }`
- Returns: `{ correlation_id, status, progress }` (progress: 0=running, 1=done)

### `bridge.list_sessions`
Input: `{}`
- Returns: `{ sessions: [{ id, state, updated_at }] }`

### `bridge.read_log`
Input: `{ correlation_id, tail? }` (tail defaults to 200)
- Returns: `{ correlation_id, lines: string[] }`

---

## 8. Session State Machine

```
queued -> running -> done
                  -> error
                  -> timeout
```

v1 is synchronous: `bridge.run` blocks until the backend process exits. Session goes directly `queued -> running -> {done|error|timeout}` within a single MCP tool call.

---

## Out of Scope (v2)

- Additional backends: aider, opencode, cursor-cli
- Concurrent execution / queue management
- Streaming output
- Web UI dashboard
- Auto-discovery of installed CLI tools
- Log retention enforcement
