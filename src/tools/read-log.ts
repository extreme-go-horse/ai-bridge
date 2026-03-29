import fs from 'fs'
import path from 'path'

function findLogFile(correlation_id: string, auditDir: string): string | null {
  if (!fs.existsSync(auditDir)) return null
  const dates = fs.readdirSync(auditDir).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse()
  for (const date of dates) {
    const p = path.join(auditDir, date, `${correlation_id}.jsonl`)
    if (fs.existsSync(p)) return p
  }
  return null
}

export function handleReadLog(input: { correlation_id: string; tail?: number }, auditDir: string): object {
  const filePath = findLogFile(input.correlation_id, auditDir)
  if (!filePath) throw new Error(`Audit log not found for: ${input.correlation_id}`)
  const lines = fs.readFileSync(filePath, 'utf-8').split('\n').filter(Boolean).slice(-(input.tail ?? 200))
  return { correlation_id: input.correlation_id, lines }
}
