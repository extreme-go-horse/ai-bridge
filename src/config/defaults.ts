import path from 'path'
import os from 'os'
import type { BridgeConfig } from './types.js'

export const DEFAULT_CONFIG: BridgeConfig = {
  backends: {
    codex: { binary: 'codex', timeout_ms: 300_000 },
    claude: { binary: 'claude', timeout_ms: 120_000 },
  },
  audit: {
    dir: path.join(os.homedir(), '.ai-bridge', 'audit'),
    retention_days: 30,
  },
}
