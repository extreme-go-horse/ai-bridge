import { generateCorrelationId } from '../util/correlation.js'
import type { BackendRegistry } from '../backends/registry.js'
import type { SessionStore } from '../session-store.js'
import type { AuditLogger } from '../audit/logger.js'
import type { BridgeConfig } from '../config/types.js'
import type { RunRequest } from '../types.js'

interface RunInput {
  target: string; task: string
  context?: { working_dir?: string; files?: string[]; mode?: string }
  timeout_ms?: number; correlation_id?: string
}

export async function handleRun(
  input: RunInput,
  registry: BackendRegistry,
  sessions: SessionStore,
  logger: AuditLogger,
  config: BridgeConfig,
): Promise<object> {
  const correlation_id = input.correlation_id ?? generateCorrelationId()
  const backend = registry.get(input.target)
  const timeout_ms = input.timeout_ms ?? config.backends[input.target]?.timeout_ms ?? 300_000
  const timestamp = new Date().toISOString()

  const auditFilePath = await logger.logRequest({
    type: 'request', v: 1, correlation_id, timestamp,
    target: input.target, task: input.task,
    context: (input.context ?? {}) as Record<string, unknown>,
    timeout_ms,
  })

  const logs_ref = logger.getLogsRef(correlation_id, timestamp)
  sessions.set({ id: correlation_id, status: 'running', updated_at: new Date().toISOString(), logs_ref })

  const req: RunRequest = {
    target: input.target, task: input.task,
    context: input.context as RunRequest['context'],
    timeout_ms, correlation_id,
  }

  const execStart = Date.now()
  const result = await backend.run(req)
  const duration_ms = Date.now() - execStart

  const sessionStatus = result.status === 'ok' ? 'done' : result.status
  sessions.set({ id: correlation_id, status: sessionStatus, updated_at: new Date().toISOString(), logs_ref })

  await logger.logResponse(auditFilePath, {
    type: 'response', v: 1, correlation_id,
    timestamp: new Date().toISOString(),
    status: result.status, summary: result.summary,
    duration_ms, artifacts: result.artifacts,
    error: result.status === 'error' ? { code: 'EXEC_ERROR', message: result.summary } : null,
  })

  return { correlation_id, status: result.status, summary: result.summary, artifacts: result.artifacts, logs_ref }
}
