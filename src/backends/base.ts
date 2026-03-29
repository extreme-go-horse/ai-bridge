import type { RunRequest, BackendResult } from '../types.js'

export interface Backend {
  readonly name: string
  run(req: RunRequest): Promise<BackendResult>
  isAvailable(): Promise<boolean>
}
