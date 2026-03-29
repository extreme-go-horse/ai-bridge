import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import os from 'os'

let tmpDir: string
beforeEach(() => { tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-')) })
afterEach(() => { fs.rmSync(tmpDir, { recursive: true, force: true }); delete process.env.AI_BRIDGE_CONFIG })

describe('loadConfig', () => {
  it('returns defaults when no file exists', async () => {
    const { loadConfig } = await import('../../../src/config/loader.js')
    const { DEFAULT_CONFIG } = await import('../../../src/config/defaults.js')
    const cfg = loadConfig(path.join(tmpDir, 'missing.yaml'))
    expect(cfg).toEqual(DEFAULT_CONFIG)
  })

  it('merges partial YAML over defaults', async () => {
    const { loadConfig } = await import('../../../src/config/loader.js')
    const p = path.join(tmpDir, 'c.yaml')
    fs.writeFileSync(p, 'backends:\n  codex:\n    timeout_ms: 60000\n')
    const cfg = loadConfig(p)
    expect(cfg.backends.codex.timeout_ms).toBe(60000)
    expect(cfg.backends.claude.binary).toBe('claude')
  })

  it('throws on invalid YAML', async () => {
    const { loadConfig } = await import('../../../src/config/loader.js')
    const p = path.join(tmpDir, 'bad.yaml')
    fs.writeFileSync(p, ': bad: [')
    expect(() => loadConfig(p)).toThrow()
  })

  it('reads AI_BRIDGE_CONFIG env var', async () => {
    const { loadConfig } = await import('../../../src/config/loader.js')
    const p = path.join(tmpDir, 'env.yaml')
    fs.writeFileSync(p, 'backends:\n  claude:\n    timeout_ms: 999\n')
    process.env.AI_BRIDGE_CONFIG = p
    const cfg = loadConfig()
    expect(cfg.backends.claude.timeout_ms).toBe(999)
  })
})
