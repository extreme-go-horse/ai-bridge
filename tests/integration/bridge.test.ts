import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { handleRun } from '../../src/tools/run.js'
import { handleStatus } from '../../src/tools/status.js'
import { handleListSessions } from '../../src/tools/list-sessions.js'
import { handleReadLog } from '../../src/tools/read-log.js'
import { BackendRegistry } from '../../src/backends/registry.js'
import { SessionStore } from '../../src/session-store.js'
import { AuditLogger } from '../../src/audit/logger.js'
import { DEFAULT_CONFIG } from '../../src/config/defaults.js'
import type { Backend } from '../../src/backends/base.js'
import type { RunRequest, BackendResult } from '../../src/types.js'

class MockBackend implements Backend {
  readonly name = 'mock'
  constructor(private result: BackendResult) {}
  async run(_req: RunRequest): Promise<BackendResult> { return this.result }
  async isAvailable(): Promise<boolean> { return true }
}

let tmpDir: string, registry: BackendRegistry, sessions: SessionStore, logger: AuditLogger, config: typeof DEFAULT_CONFIG

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-'))
  registry = new BackendRegistry()
  registry.register(new MockBackend({ status: 'ok', summary: 'Mock ok', artifacts: [] }))
  sessions = new SessionStore()
  logger = new AuditLogger(tmpDir)
  config = { ...DEFAULT_CONFIG, audit: { ...DEFAULT_CONFIG.audit, dir: tmpDir } }
})
afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }))

describe('bridge.run', () => {
  it('returns correlation_id, status, logs_ref', async () => {
    const r = await handleRun({ target: 'mock', task: 'test' }, registry, sessions, logger, config) as any
    expect(r.status).toBe('ok')
    expect(r.correlation_id).toBeTruthy()
    expect(r.logs_ref).toMatch(/\.jsonl$/)
  })

  it('writes 2-line audit JSONL', async () => {
    const r = await handleRun({ target: 'mock', task: 'audit test' }, registry, sessions, logger, config) as any
    const auditPath = path.join(tmpDir, r.logs_ref)
    const lines = fs.readFileSync(auditPath, 'utf-8').split('\n').filter(Boolean)
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0]).type).toBe('request')
    expect(JSON.parse(lines[1]).type).toBe('response')
  })

  it('stores session as done', async () => {
    const r = await handleRun({ target: 'mock', task: 'session test' }, registry, sessions, logger, config) as any
    expect(sessions.get(r.correlation_id)?.status).toBe('done')
  })

  it('stores session as error when backend errors', async () => {
    const errRegistry = new BackendRegistry()
    errRegistry.register(new MockBackend({ status: 'error', summary: 'fail', artifacts: [] }))
    const r = await handleRun({ target: 'mock', task: 'err test' }, errRegistry, sessions, logger, config) as any
    expect(r.status).toBe('error')
    expect(sessions.get(r.correlation_id)?.status).toBe('error')
  })
})

describe('bridge.status', () => {
  it('returns done + progress=1 after run', async () => {
    const r = await handleRun({ target: 'mock', task: 't' }, registry, sessions, logger, config) as any
    const s = handleStatus({ correlation_id: r.correlation_id }, sessions) as any
    expect(s.status).toBe('done')
    expect(s.progress).toBe(1)
  })

  it('throws on unknown correlation_id', () => {
    expect(() => handleStatus({ correlation_id: 'nope' }, sessions)).toThrow('Session not found')
  })
})

describe('bridge.list_sessions', () => {
  it('returns all sessions', async () => {
    await handleRun({ target: 'mock', task: 't1' }, registry, sessions, logger, config)
    await handleRun({ target: 'mock', task: 't2' }, registry, sessions, logger, config)
    const list = handleListSessions(sessions) as any
    expect(list.sessions).toHaveLength(2)
  })
})

describe('bridge.read_log', () => {
  it('returns 2 lines for completed run', async () => {
    const r = await handleRun({ target: 'mock', task: 'log test' }, registry, sessions, logger, config) as any
    const log = handleReadLog({ correlation_id: r.correlation_id }, tmpDir) as any
    expect(log.lines).toHaveLength(2)
  })

  it('throws on missing correlation_id', () => {
    expect(() => handleReadLog({ correlation_id: 'ghost' }, tmpDir)).toThrow('not found')
  })
})
