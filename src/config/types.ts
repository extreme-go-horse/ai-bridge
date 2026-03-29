export interface BackendConfig {
  binary: string
  timeout_ms: number
}

export interface AuditConfig {
  dir: string
  retention_days: number
}

export interface BridgeConfig {
  backends: Record<string, BackendConfig>
  audit: AuditConfig
}
