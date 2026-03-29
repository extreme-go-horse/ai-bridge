# ai-bridge

Universal MCP bridge between AI CLI tools. v1: Claude Code ↔ Codex + Claude CLI.

## What it does

Exposes a stable MCP contract so Claude Code can invoke Codex or Claude as backends without fragile Bash wrappers. Every invocation is audited in JSONL format.

## MCP Tools

| Tool | Description |
|------|-------------|
| `bridge.run` | Execute a task on a backend (codex or claude) |
| `bridge.status` | Check state of a session by correlation_id |
| `bridge.list_sessions` | List recent sessions |
| `bridge.read_log` | Read JSONL audit log for a session |

## Setup

### 1. Install

```bash
git clone https://github.com/extreme-go-horse/ai-bridge.git
cd ai-bridge
npm install && npm run build
```

### 2. Register in Claude Code

Add to `~/.claude/settings.json` under `mcpServers`:

```json
{
  "mcpServers": {
    "ai-bridge": {
      "command": "node",
      "args": ["/absolute/path/to/ai-bridge/dist/index.js"]
    }
  }
}
```

### 3. Config (optional)

Create `~/.ai-bridge/config.yaml`:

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
```

## Usage

Example bridge.run call from Claude Code:

```json
bridge.run({
  "target": "codex",
  "task": "Review src/auth.ts for security issues",
  "context": {
    "working_dir": "/my/repo",
    "files": ["src/auth.ts"],
    "mode": "review"
  }
})
```

Returns:
```json
{
  "correlation_id": "550e8400-...",
  "status": "ok",
  "summary": "Found 2 issues...",
  "artifacts": [],
  "logs_ref": "2026-03-29/550e8400-....jsonl"
}
```

## Audit Trail

Every invocation writes to `~/.ai-bridge/audit/{date}/{correlation_id}.jsonl` with two entries:

```jsonl
{"type":"request","v":1,"correlation_id":"...","timestamp":"...","target":"codex","task":"...","context":{...},"timeout_ms":300000}
{"type":"response","v":1,"correlation_id":"...","timestamp":"...","status":"ok","summary":"...","duration_ms":1234,"artifacts":[],"error":null}
```

## Tests

```bash
npm test
```

## Architecture

```
Claude Code (MCP client)
  -> ai-bridge (MCP server, stdio transport)
    -> src/server.ts      — McpServer, tool registration
    -> src/tools/         — bridge.run / status / list_sessions / read_log handlers
    -> src/backends/      — CodexBackend, ClaudeBackend (pluggable)
    -> src/util/execute.ts — shared process runner with timeout
    -> src/audit/         — JSONL audit logger
    -> src/config/        — YAML config loader with defaults
```
