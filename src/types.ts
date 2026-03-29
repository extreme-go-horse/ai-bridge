export interface RunRequest {
  target: string
  task: string
  context?: {
    working_dir?: string
    files?: string[]
    mode?: 'analysis' | 'edit' | 'review'
  }
  timeout_ms?: number
  correlation_id?: string
  retry_of?: string
}

export interface BackendResult {
  status: 'ok' | 'error' | 'timeout'
  summary: string
  artifacts: string[]
}

export interface RunResult {
  correlation_id: string
  status: 'ok' | 'error' | 'timeout'
  summary: string
  artifacts: string[]
  logs_ref: string
}

export interface SessionEntry {
  id: string
  status: 'queued' | 'running' | 'done' | 'error' | 'timeout'
  updated_at: string
  logs_ref?: string
}
