import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { loadConfig } from './config/loader.js'
import { BackendRegistry } from './backends/registry.js'
import { CodexBackend } from './backends/codex.js'
import { ClaudeBackend } from './backends/claude.js'
import { SessionStore } from './session-store.js'
import { AuditLogger } from './audit/logger.js'
import { createServer } from './server.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const registry = new BackendRegistry()
  registry.register(new CodexBackend(config.backends.codex?.binary, config.backends.codex?.timeout_ms))
  registry.register(new ClaudeBackend(config.backends.claude?.binary, config.backends.claude?.timeout_ms))

  for (const name of registry.list()) {
    const available = await registry.get(name).isAvailable()
    if (!available) console.error(`[ai-bridge] WARNING: backend "${name}" binary not found`)
  }

  const sessions = new SessionStore()
  const logger = new AuditLogger(config.audit.dir)
  const server = createServer(registry, sessions, logger, config)
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('[ai-bridge] Server running on stdio')
}

main().catch((err) => { console.error('[ai-bridge] Fatal:', err); process.exit(1) })
