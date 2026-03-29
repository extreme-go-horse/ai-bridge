/**
 * MCP protocol-level tests for ai-bridge server.
 *
 * These tests go through the full MCP stack (Client → InMemoryTransport → McpServer)
 * instead of calling tool handlers directly. They verify that:
 * - Tools are registered and discoverable via listTools()
 * - Input schemas are correct (required fields, types)
 * - Tool responses are valid JSON with expected fields
 * - Error cases propagate correctly through the MCP layer
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { BackendRegistry } from '../../src/backends/registry.js'
import { SessionStore } from '../../src/session-store.js'
import { AuditLogger } from '../../src/audit/logger.js'
import { DEFAULT_CONFIG } from '../../src/config/defaults.js'
import { createServer } from '../../src/server.js'
import type { Backend } from '../../src/backends/base.js'
import type { RunRequest, BackendResult } from '../../src/types.js'

// ── Mock backend ──────────────────────────────────────────────────────────────

class MockBackend implements Backend {
  readonly name = 'mock'
  calls: RunRequest[] = []
  private nextResult: BackendResult

  constructor(result: BackendResult = { status: 'ok', summary: 'mock result', artifacts: [] }) {
    this.nextResult = result
  }

  setNextResult(r: BackendResult) { this.nextResult = r }
  async run(req: RunRequest): Promise<BackendResult> { this.calls.push(req); return this.nextResult }
  async isAvailable(): Promise<boolean> { return true }
}

// ── Test helpers ──────────────────────────────────────────────────────────────

function parseToolText(result: { content: Array<{ type: string; text?: string }> }): unknown {
  const text = result.content.find(c => c.type === 'text')?.text
  if (!text) throw new Error('No text content in tool result')
  return JSON.parse(text)
}

// ── Fixture ───────────────────────────────────────────────────────────────────

let tmpDir: string
let client: Client
let mockBackend: MockBackend

beforeEach(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-test-'))

  mockBackend = new MockBackend()
  const registry = new BackendRegistry()
  registry.register(mockBackend)

  const sessions = new SessionStore()
  const logger = new AuditLogger(tmpDir)
  const config = { ...DEFAULT_CONFIG, audit: { ...DEFAULT_CONFIG.audit, dir: tmpDir } }

  const server = createServer(registry, sessions, logger, config)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()

  client = new Client({ name: 'test-client', version: '1.0.0' })
  await server.connect(serverTransport)
  await client.connect(clientTransport)
})

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

// ── Tool discovery ────────────────────────────────────────────────────────────

describe('listTools', () => {
  it('exposes all 4 bridge tools', async () => {
    const { tools } = await client.listTools()
    const names = tools.map(t => t.name)
    expect(names).toContain('bridge.run')
    expect(names).toContain('bridge.status')
    expect(names).toContain('bridge.list_sessions')
    expect(names).toContain('bridge.read_log')
  })

  it('bridge.run has required fields target and task', async () => {
    const { tools } = await client.listTools()
    const run = tools.find(t => t.name === 'bridge.run')!
    const required = run.inputSchema.required as string[]
    expect(required).toContain('target')
    expect(required).toContain('task')
  })

  it('bridge.status has required field correlation_id', async () => {
    const { tools } = await client.listTools()
    const status = tools.find(t => t.name === 'bridge.status')!
    const required = status.inputSchema.required as string[]
    expect(required).toContain('correlation_id')
  })

  it('bridge.list_sessions has no required fields', async () => {
    const { tools } = await client.listTools()
    const list = tools.find(t => t.name === 'bridge.list_sessions')!
    const required = (list.inputSchema.required ?? []) as string[]
    expect(required).toHaveLength(0)
  })

  it('bridge.read_log has required field correlation_id', async () => {
    const { tools } = await client.listTools()
    const readLog = tools.find(t => t.name === 'bridge.read_log')!
    const required = readLog.inputSchema.required as string[]
    expect(required).toContain('correlation_id')
  })
})

// ── bridge.run ────────────────────────────────────────────────────────────────

describe('bridge.run', () => {
  it('returns correlation_id, status ok, summary, logs_ref', async () => {
    const result = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'review auth.ts' } })
    const data = parseToolText(result) as any
    expect(data.status).toBe('ok')
    expect(data.correlation_id).toBeTruthy()
    expect(data.summary).toBe('mock result')
    expect(data.logs_ref).toMatch(/\.jsonl$/)
  })

  it('passes context to backend', async () => {
    await client.callTool({
      name: 'bridge.run',
      arguments: {
        target: 'mock',
        task: 'edit src/api.ts',
        context: { working_dir: '/myrepo', files: ['src/api.ts'], mode: 'edit' }
      }
    })
    expect(mockBackend.calls).toHaveLength(1)
    expect(mockBackend.calls[0].context?.mode).toBe('edit')
    expect(mockBackend.calls[0].context?.files).toContain('src/api.ts')
  })

  it('uses provided correlation_id', async () => {
    const result = await client.callTool({
      name: 'bridge.run',
      arguments: { target: 'mock', task: 'task', correlation_id: 'my-fixed-id' }
    })
    const data = parseToolText(result) as any
    expect(data.correlation_id).toBe('my-fixed-id')
  })

  it('returns error status when backend errors', async () => {
    mockBackend.setNextResult({ status: 'error', summary: 'backend failed', artifacts: [] })
    const result = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'fail' } })
    const data = parseToolText(result) as any
    expect(data.status).toBe('error')
    expect(data.summary).toBe('backend failed')
  })

  it('returns timeout status when backend times out', async () => {
    mockBackend.setNextResult({ status: 'timeout', summary: 'Execution timed out after 300000ms', artifacts: [] })
    const result = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'slow task' } })
    const data = parseToolText(result) as any
    expect(data.status).toBe('timeout')
  })

  it('writes audit JSONL file with 2 entries', async () => {
    const result = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'audit check' } })
    const data = parseToolText(result) as any
    const auditPath = path.join(tmpDir, data.logs_ref)
    const lines = fs.readFileSync(auditPath, 'utf-8').split('\n').filter(Boolean)
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0]).type).toBe('request')
    expect(JSON.parse(lines[1]).type).toBe('response')
  })

  it('rejects unknown backend with error content', async () => {
    // bridge.run with unknown backend should throw or return isError:true
    const result = await client.callTool({
      name: 'bridge.run',
      arguments: { target: 'nonexistent', task: 'task' }
    })
    // MCP SDK wraps thrown errors as isError:true content
    expect(result.isError).toBe(true)
  })
})

// ── bridge.status ─────────────────────────────────────────────────────────────

describe('bridge.status', () => {
  it('returns done and progress=1 after successful run', async () => {
    const runResult = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 't' } })
    const { correlation_id } = parseToolText(runResult) as any

    const statusResult = await client.callTool({ name: 'bridge.status', arguments: { correlation_id } })
    const data = parseToolText(statusResult) as any
    expect(data.status).toBe('done')
    expect(data.progress).toBe(1)
    expect(data.correlation_id).toBe(correlation_id)
  })

  it('returns error status after backend error', async () => {
    mockBackend.setNextResult({ status: 'error', summary: 'failed', artifacts: [] })
    const runResult = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 't' } })
    const { correlation_id } = parseToolText(runResult) as any

    const statusResult = await client.callTool({ name: 'bridge.status', arguments: { correlation_id } })
    const data = parseToolText(statusResult) as any
    expect(data.status).toBe('error')
    expect(data.progress).toBe(1)
  })

  it('returns isError for unknown correlation_id', async () => {
    const result = await client.callTool({ name: 'bridge.status', arguments: { correlation_id: 'ghost-id' } })
    expect(result.isError).toBe(true)
  })
})

// ── bridge.list_sessions ──────────────────────────────────────────────────────

describe('bridge.list_sessions', () => {
  it('returns empty sessions array initially', async () => {
    const result = await client.callTool({ name: 'bridge.list_sessions', arguments: {} })
    const data = parseToolText(result) as any
    expect(Array.isArray(data.sessions)).toBe(true)
    expect(data.sessions).toHaveLength(0)
  })

  it('returns sessions after runs', async () => {
    await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'task 1' } })
    await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'task 2' } })

    const result = await client.callTool({ name: 'bridge.list_sessions', arguments: {} })
    const data = parseToolText(result) as any
    expect(data.sessions).toHaveLength(2)
    expect(data.sessions[0]).toHaveProperty('id')
    expect(data.sessions[0]).toHaveProperty('state')
    expect(data.sessions[0]).toHaveProperty('updated_at')
  })

  it('most recent session appears first', async () => {
    const r1 = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'first' } })
    const id1 = (parseToolText(r1) as any).correlation_id
    // small delay to ensure different updated_at timestamps
    await new Promise(r => setTimeout(r, 5))
    const r2 = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'second' } })
    const id2 = (parseToolText(r2) as any).correlation_id

    const list = await client.callTool({ name: 'bridge.list_sessions', arguments: {} })
    const sessions = (parseToolText(list) as any).sessions
    // Most recent first
    expect(sessions[0].id).toBe(id2)
    expect(sessions[1].id).toBe(id1)
  })
})

// ── bridge.read_log ───────────────────────────────────────────────────────────

describe('bridge.read_log', () => {
  it('returns 2 lines for a completed run', async () => {
    const runResult = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'log test' } })
    const { correlation_id } = parseToolText(runResult) as any

    const logResult = await client.callTool({ name: 'bridge.read_log', arguments: { correlation_id } })
    const data = parseToolText(logResult) as any
    expect(data.lines).toHaveLength(2)
    expect(JSON.parse(data.lines[0]).type).toBe('request')
    expect(JSON.parse(data.lines[1]).type).toBe('response')
  })

  it('respects tail parameter', async () => {
    const runResult = await client.callTool({ name: 'bridge.run', arguments: { target: 'mock', task: 'tail test' } })
    const { correlation_id } = parseToolText(runResult) as any

    const logResult = await client.callTool({ name: 'bridge.read_log', arguments: { correlation_id, tail: 1 } })
    const data = parseToolText(logResult) as any
    expect(data.lines).toHaveLength(1)
    expect(JSON.parse(data.lines[0]).type).toBe('response')
  })

  it('returns isError for unknown correlation_id', async () => {
    const result = await client.callTool({ name: 'bridge.read_log', arguments: { correlation_id: 'no-such-id' } })
    expect(result.isError).toBe(true)
  })

  it('log lines contain correct correlation_id', async () => {
    const runResult = await client.callTool({
      name: 'bridge.run',
      arguments: { target: 'mock', task: 'correlation check', correlation_id: 'test-corr-id' }
    })
    const logResult = await client.callTool({ name: 'bridge.read_log', arguments: { correlation_id: 'test-corr-id' } })
    const data = parseToolText(logResult) as any
    const req = JSON.parse(data.lines[0])
    const res = JSON.parse(data.lines[1])
    expect(req.correlation_id).toBe('test-corr-id')
    expect(res.correlation_id).toBe('test-corr-id')
  })
})
