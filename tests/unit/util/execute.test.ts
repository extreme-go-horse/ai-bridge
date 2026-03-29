import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'events'
import * as childProcess from 'child_process'

vi.mock('child_process')

import { executeWithTimeout } from '../../../src/util/execute.js'

function makeFakeProcess(opts: {
  stdout?: string; stderr?: string; exitCode?: number | null
  error?: Error; delay?: number
}) {
  const proc = new EventEmitter() as any
  proc.stdout = new EventEmitter()
  proc.stderr = new EventEmitter()
  proc.kill = vi.fn(() => {
    setTimeout(() => proc.emit('close', null), 5)
  })
  setTimeout(() => {
    if (opts.error) proc.emit('error', opts.error)
    if (opts.stdout) proc.stdout.emit('data', Buffer.from(opts.stdout))
    if (opts.stderr) proc.stderr.emit('data', Buffer.from(opts.stderr))
    proc.emit('close', opts.exitCode ?? 0)
  }, opts.delay ?? 10)
  return proc
}

describe('executeWithTimeout', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('returns stdout and exit_code 0 on success', async () => {
    vi.spyOn(childProcess, 'spawn').mockReturnValue(makeFakeProcess({ stdout: 'hello', exitCode: 0 }) as any)
    const result = await executeWithTimeout({ binary: 'echo', args: ['hello'], cwd: '/tmp', timeout_ms: 1000, correlation_id: 'c1' })
    expect(result.exit_code).toBe(0)
    expect(result.stdout).toBe('hello')
    expect(result.timed_out).toBe(false)
  })

  it('returns non-zero exit_code and stderr on failure', async () => {
    vi.spyOn(childProcess, 'spawn').mockReturnValue(makeFakeProcess({ stderr: 'cmd failed', exitCode: 1 }) as any)
    const result = await executeWithTimeout({ binary: 'false', args: [], cwd: '/tmp', timeout_ms: 1000, correlation_id: 'c2' })
    expect(result.exit_code).toBe(1)
    expect(result.stderr).toBe('cmd failed')
  })

  it('kills process and sets timed_out=true on timeout', async () => {
    const fakeProc = makeFakeProcess({ stdout: '', exitCode: 0, delay: 200 })
    vi.spyOn(childProcess, 'spawn').mockReturnValue(fakeProc as any)
    const result = await executeWithTimeout({ binary: 'sleep', args: ['10'], cwd: '/tmp', timeout_ms: 30, correlation_id: 'c3' })
    expect(fakeProc.kill).toHaveBeenCalledWith('SIGTERM')
    expect(result.timed_out).toBe(true)
  })

  it('returns exit_code=1 and error message on spawn error', async () => {
    const err = Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' })
    vi.spyOn(childProcess, 'spawn').mockReturnValue(makeFakeProcess({ error: err, exitCode: null }) as any)
    const result = await executeWithTimeout({ binary: 'nope', args: [], cwd: '/tmp', timeout_ms: 1000, correlation_id: 'c4' })
    expect(result.exit_code).toBe(1)
    expect(result.stderr).toContain('ENOENT')
  })
})
