import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BackendRegistry } from './backends/registry.js'
import type { SessionStore } from './session-store.js'
import type { AuditLogger } from './audit/logger.js'
import type { BridgeConfig } from './config/types.js'
import { handleRun } from './tools/run.js'
import { handleStatus } from './tools/status.js'
import { handleListSessions } from './tools/list-sessions.js'
import { handleReadLog } from './tools/read-log.js'

export function createServer(
  registry: BackendRegistry,
  sessions: SessionStore,
  logger: AuditLogger,
  config: BridgeConfig,
): McpServer {
  const server = new McpServer({ name: 'ai-bridge', version: '1.0.0' })

  server.tool('bridge.run', 'Execute a task on a registered AI CLI backend', {
    target: z.string().describe('Backend name: codex or claude'),
    task: z.string().describe('Task description to execute'),
    context: z.object({
      working_dir: z.string().optional(),
      files: z.array(z.string()).optional(),
      mode: z.enum(['analysis', 'edit', 'review']).optional(),
    }).optional(),
    timeout_ms: z.number().optional(),
    correlation_id: z.string().optional(),
  }, async (input) => {
    const result = await handleRun(input, registry, sessions, logger, config)
    return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
  })

  server.tool('bridge.status', 'Check execution state of a bridge session', {
    correlation_id: z.string(),
  }, (input) => {
    const result = handleStatus(input, sessions)
    return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
  })

  server.tool('bridge.list_sessions', 'List active or recent bridge sessions', {}, () => {
    const result = handleListSessions(sessions)
    return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
  })

  server.tool('bridge.read_log', 'Read audit logs for a specific execution', {
    correlation_id: z.string(),
    tail: z.number().optional().describe('Number of lines to return (default: 200)'),
  }, (input) => {
    const result = handleReadLog(input, config.audit.dir)
    return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
  })

  return server
}
