import type { SessionEntry } from './types.js'

export class SessionStore {
  private readonly sessions = new Map<string, SessionEntry>()

  set(entry: SessionEntry): void { this.sessions.set(entry.id, entry) }
  get(id: string): SessionEntry | undefined { return this.sessions.get(id) }
  list(): SessionEntry[] {
    return [...this.sessions.values()]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, 100)
  }
}
