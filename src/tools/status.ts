import type { SessionStore } from '../session-store.js'

export function handleStatus(input: { correlation_id: string }, sessions: SessionStore): object {
  const session = sessions.get(input.correlation_id)
  if (!session) throw new Error(`Session not found: ${input.correlation_id}`)
  const progress = ['done', 'error', 'timeout'].includes(session.status) ? 1 : 0
  return { correlation_id: session.id, status: session.status, progress }
}
