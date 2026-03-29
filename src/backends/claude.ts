import type { Backend } from './base.js'
import type { RunRequest, BackendResult } from '../types.js'
import { executeWithTimeout, type ExecResult } from '../util/execute.js'

export class ClaudeBackend implements Backend {
  readonly name = 'claude'

  constructor(
    private readonly binary = 'claude',
    private readonly defaultTimeout = 120_000,
  ) {}

  async run(req: RunRequest): Promise<BackendResult> {
    const result = await executeWithTimeout({
      binary: this.binary,
      args: this.buildArgs(req.task, req.context?.files ?? []),
      cwd: req.context?.working_dir ?? process.cwd(),
      timeout_ms: req.timeout_ms ?? this.defaultTimeout,
      correlation_id: req.correlation_id ?? '',
    })
    return this.parseOutput(result)
  }

  buildArgs(task: string, files: string[]): string[] {
    const args = ['--print', task]
    if (files.length > 0) args.push('--', ...files)
    return args
  }

  parseOutput(result: ExecResult): BackendResult {
    if (result.timed_out) return { status: 'timeout', summary: `Execution timed out after ${result.duration_ms}ms`, artifacts: [] }
    if (result.exit_code === 0) return { status: 'ok', summary: result.stdout.trim() || 'Completed successfully', artifacts: [] }
    const partial = result.stdout.trim()
    const msg = result.stderr.trim() || `Process exited with code ${result.exit_code}`
    return { status: 'error', summary: partial ? `[partial] ${partial}\n${msg}` : msg, artifacts: [] }
  }

  async isAvailable(): Promise<boolean> {
    const r = await executeWithTimeout({ binary: 'which', args: [this.binary], cwd: process.cwd(), timeout_ms: 5_000, correlation_id: 'avail' })
    return r.exit_code === 0
  }
}
