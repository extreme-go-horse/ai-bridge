import fs from 'fs'
import yaml from 'js-yaml'
import path from 'path'
import os from 'os'
import type { BridgeConfig } from './types.js'
import { DEFAULT_CONFIG } from './defaults.js'

function deepMerge(base: Record<string, unknown>, override: Record<string, unknown>): Record<string, unknown> {
  const result = { ...base }
  for (const key of Object.keys(override)) {
    const ov = override[key]
    const bv = base[key]
    if (ov !== null && typeof ov === 'object' && !Array.isArray(ov) && typeof bv === 'object' && bv !== null && !Array.isArray(bv)) {
      result[key] = deepMerge(bv as Record<string, unknown>, ov as Record<string, unknown>)
    } else if (ov !== undefined) {
      result[key] = ov
    }
  }
  return result
}

export function loadConfig(configPath?: string): BridgeConfig {
  const filePath = configPath ?? process.env.AI_BRIDGE_CONFIG ?? path.join(os.homedir(), '.ai-bridge', 'config.yaml')
  if (!fs.existsSync(filePath)) return DEFAULT_CONFIG
  const raw = fs.readFileSync(filePath, 'utf-8')
  const parsed = yaml.load(raw)
  if (typeof parsed !== 'object' || parsed === null) throw new Error(`Invalid config at ${filePath}`)
  return deepMerge(DEFAULT_CONFIG as unknown as Record<string, unknown>, parsed as Record<string, unknown>) as unknown as BridgeConfig
}
