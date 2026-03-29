import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { AuditLogger } from '../../../src/audit/logger.js'

let tmpDir: string, logger: AuditLogger
beforeEach(() => { tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-')); logger = new AuditLogger(tmpDir) })
afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }))

describe('AuditLogger', () => {
  it('writes request as valid JSON line', async () => {
    const fp = await logger.logRequest({ type: 'request', v: 1, correlation_id: 'abc', timestamp: '2026-03-29T10:00:00.000Z', target: 'codex', task: 'review', context: {}, timeout_ms: 300000 })
    const lines = fs.readFileSync(fp, 'utf-8').split('\n').filter(Boolean)
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0]).correlation_id).toBe('abc')
  })

  it('appends response to same file', async () => {
    const fp = await logger.logRequest({ type: 'request', v: 1, correlation_id: 'xyz', timestamp: '2026-03-29T10:00:00.000Z', target: 'claude', task: 't', context: {}, timeout_ms: 1000 })
    await logger.logResponse(fp, { type: 'response', v: 1, correlation_id: 'xyz', timestamp: '2026-03-29T10:01:00.000Z', status: 'ok', summary: 'done', duration_ms: 100, artifacts: [], error: null })
    const lines = fs.readFileSync(fp, 'utf-8').split('\n').filter(Boolean)
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[1]).type).toBe('response')
  })

  it('creates date-based directory', async () => {
    const fp = await logger.logRequest({ type: 'request', v: 1, correlation_id: 'dir-test', timestamp: '2026-03-29T10:00:00.000Z', target: 'codex', task: 't', context: {}, timeout_ms: 1000 })
    expect(fp).toContain('2026-03-29')
    expect(fp).toContain('dir-test.jsonl')
  })

  it('getLogsRef returns relative path', () => {
    expect(logger.getLogsRef('my-id', '2026-03-29T10:00:00.000Z')).toBe('2026-03-29/my-id.jsonl')
  })
})
