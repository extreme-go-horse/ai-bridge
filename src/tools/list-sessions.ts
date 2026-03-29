import type { SessionStore } from '../session-store.js'

export function handleListSessions(sessions: SessionStore): object {
  return {
    sessions: sessions.list().map(s => ({ id: s.id, state: s.status === 'done' ? 'active' : s.status, updated_at: s.updated_at }))
  }
}
