import fs from 'fs'
import path from 'path'

export interface AuditRequestEntry {
  type: 'request'; v: 1
  correlation_id: string; timestamp: string; target: string
  task: string; context: Record<string, unknown>; timeout_ms: number
}

export interface AuditResponseEntry {
  type: 'response'; v: 1
  correlation_id: string; timestamp: string
  status: 'ok' | 'error' | 'timeout'; summary: string
  duration_ms: number; artifacts: string[]
  error: { code: string; message: string } | null
}

export class AuditLogger {
  constructor(private readonly auditDir: string) {}

  async logRequest(req: AuditRequestEntry): Promise<string> {
    const date = req.timestamp.slice(0, 10)
    const dir = path.join(this.auditDir, date)
    fs.mkdirSync(dir, { recursive: true })
    const filePath = path.join(dir, `${req.correlation_id}.jsonl`)
    fs.appendFileSync(filePath, JSON.stringify(req) + '\n')
    return filePath
  }

  async logResponse(filePath: string, res: AuditResponseEntry): Promise<void> {
    fs.appendFileSync(filePath, JSON.stringify(res) + '\n')
  }

  getLogsRef(correlation_id: string, timestamp: string): string {
    return `${timestamp.slice(0, 10)}/${correlation_id}.jsonl`
  }
}
