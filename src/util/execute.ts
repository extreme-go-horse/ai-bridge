import { spawn } from 'child_process'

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

export async function executeWithTimeout(opts: ExecOptions): Promise<ExecResult> {
  return new Promise((resolve) => {
    const start = Date.now()
    let timed_out = false
    let spawn_error: Error | null = null
    const stdout_chunks: Buffer[] = []
    const stderr_chunks: Buffer[] = []

    const proc = spawn(opts.binary, opts.args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
    })

    proc.stdout?.on('data', (chunk: Buffer) => stdout_chunks.push(chunk))
    proc.stderr?.on('data', (chunk: Buffer) => stderr_chunks.push(chunk))

    const timer = setTimeout(() => {
      timed_out = true
      proc.kill('SIGTERM')
    }, opts.timeout_ms)

    proc.on('error', (err) => { spawn_error = err })

    proc.on('close', (code) => {
      clearTimeout(timer)
      if (spawn_error) {
        resolve({ stdout: '', stderr: (spawn_error as Error).message, exit_code: 1, duration_ms: Date.now() - start, timed_out: false })
        return
      }
      resolve({
        stdout: Buffer.concat(stdout_chunks).toString('utf-8'),
        stderr: Buffer.concat(stderr_chunks).toString('utf-8'),
        exit_code: code ?? 1,
        duration_ms: Date.now() - start,
        timed_out,
      })
    })
  })
}
