import type { Backend } from './base.js'

export class BackendRegistry {
  private readonly backends = new Map<string, Backend>()

  register(backend: Backend): void {
    this.backends.set(backend.name, backend)
  }

  get(name: string): Backend {
    const b = this.backends.get(name)
    if (!b) throw new Error(`Unknown backend: "${name}". Available: ${[...this.backends.keys()].join(', ')}`)
    return b
  }

  list(): string[] {
    return [...this.backends.keys()]
  }
}
