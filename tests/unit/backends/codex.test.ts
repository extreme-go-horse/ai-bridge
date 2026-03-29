import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/util/execute.js', () => ({ executeWithTimeout: vi.fn() }))

import { executeWithTimeout } from '../../../src/util/execute.js'
import { CodexBackend } from '../../../src/backends/codex.js'

describe('CodexBackend', () => {
  let backend: CodexBackend
  beforeEach(() => { backend = new CodexBackend('codex', 300_000); vi.clearAllMocks() })

  describe('buildArgs', () => {
    it('uses "review" subcommand for review mode', () => {
      const args = backend.buildArgs('review this', 'review', [])
      expect(args[0]).toBe('review')
      expect(args).toContain('--full-auto')
    })
    it('uses "exec" subcommand for edit mode', () => {
      expect(backend.buildArgs('edit', 'edit', [])[0]).toBe('exec')
    })
    it('uses "exec" for analysis mode', () => {
      expect(backend.buildArgs('analyze', 'analysis', [])[0]).toBe('exec')
    })
    it('appends files after --', () => {
      const args = backend.buildArgs('task', 'review', ['a.ts', 'b.ts'])
      expect(args).toContain('--')
      expect(args).toContain('a.ts')
    })
  })

  describe('run', () => {
    it('returns ok on exit_code 0', async () => {
      vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: 'No issues', stderr: '', exit_code: 0, duration_ms: 100, timed_out: false })
      const r = await backend.run({ target: 'codex', task: 'review', correlation_id: 'c1' })
      expect(r.status).toBe('ok')
      expect(r.summary).toBe('No issues')
    })
    it('returns error on non-zero exit', async () => {
      vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: '', stderr: 'cmd not found', exit_code: 127, duration_ms: 50, timed_out: false })
      const r = await backend.run({ target: 'codex', task: 'task', correlation_id: 'c2' })
      expect(r.status).toBe('error')
      expect(r.summary).toBe('cmd not found')
    })
    it('returns timeout when timed_out=true', async () => {
      vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: '', stderr: '', exit_code: 1, duration_ms: 300000, timed_out: true })
      const r = await backend.run({ target: 'codex', task: 'task', correlation_id: 'c3' })
      expect(r.status).toBe('timeout')
      expect(r.summary).toContain('timed out')
    })
    it('prefixes [partial] when stdout non-empty on error', async () => {
      vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: 'partial out', stderr: 'crashed', exit_code: 2, duration_ms: 100, timed_out: false })
      const r = await backend.run({ target: 'codex', task: 'task', correlation_id: 'c4' })
      expect(r.summary).toContain('[partial]')
    })
  })

  describe('isAvailable', () => {
    it('returns true when which exits 0', async () => {
      vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: '/usr/bin/codex', stderr: '', exit_code: 0, duration_ms: 5, timed_out: false })
      expect(await backend.isAvailable()).toBe(true)
    })
    it('returns false when which exits non-zero', async () => {
      vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: '', stderr: '', exit_code: 1, duration_ms: 5, timed_out: false })
      expect(await backend.isAvailable()).toBe(false)
    })
  })
})
