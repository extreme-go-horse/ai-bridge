import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/util/execute.js', () => ({ executeWithTimeout: vi.fn() }))

import { executeWithTimeout } from '../../../src/util/execute.js'
import { ClaudeBackend } from '../../../src/backends/claude.js'

describe('ClaudeBackend', () => {
  let backend: ClaudeBackend
  beforeEach(() => { backend = new ClaudeBackend('claude', 120_000); vi.clearAllMocks() })

  it('buildArgs: uses --print with task', () => {
    const args = backend.buildArgs('analyze this', [])
    expect(args).toContain('--print')
    expect(args).toContain('analyze this')
  })

  it('buildArgs: appends files after --', () => {
    const args = backend.buildArgs('task', ['a.ts'])
    expect(args).toContain('--')
    expect(args).toContain('a.ts')
  })

  it('run: returns ok on exit 0', async () => {
    vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: 'Analysis done', stderr: '', exit_code: 0, duration_ms: 50, timed_out: false })
    const r = await backend.run({ target: 'claude', task: 'analyze', correlation_id: 'c1' })
    expect(r.status).toBe('ok')
    expect(r.summary).toBe('Analysis done')
  })

  it('run: returns error on non-zero exit', async () => {
    vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: '', stderr: 'rate limited', exit_code: 1, duration_ms: 10, timed_out: false })
    const r = await backend.run({ target: 'claude', task: 'task', correlation_id: 'c2' })
    expect(r.status).toBe('error')
    expect(r.summary).toBe('rate limited')
  })

  it('run: returns timeout', async () => {
    vi.mocked(executeWithTimeout).mockResolvedValue({ stdout: '', stderr: '', exit_code: 1, duration_ms: 120000, timed_out: true })
    const r = await backend.run({ target: 'claude', task: 'task', correlation_id: 'c3' })
    expect(r.status).toBe('timeout')
  })
})
