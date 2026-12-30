export type AppView = 'overview' | 'agent' | 'codex' | 'hardware' | 'security' | 'control';

export type AutonomyMode = 'observer' | 'balanced' | 'autonomous';

export type ResourceProfile = 'eco' | 'balanced' | 'performance' | 'gaming' | 'recording' | 'heavy_ai';

export type OpticalMode = 'standard' | 'advanced' | 'minimal';

export type LocalProviderType = 'strata' | 'ollama' | 'lmstudio' | 'llamacpp' | 'openai_compatible';

export type TaskStatus =
  | 'queued'
  | 'waiting_approval'
  | 'running'
  | 'succeeded'
  | 'blocked'
  | 'cancelled';

export type ActionRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type AuditSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type StorageKind = 'nvme' | 'ssd' | 'hdd' | 'mixed';

export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'apple' | 'cpu_only';

export interface HardwareProfile {
  profileName: string;
  os: string;
  cpuModel: string;
  cpuThreads: number;
  gpuVendor: GpuVendor;
  gpuModel: string;
  vramGb: number;
  ramGb: number;
  storageKind: StorageKind;
  freeDiskGb: number;
  displayResolution: string;
  refreshRateHz: number;
  detectedNote?: string;
}

export interface BrowserDetectedHardware {
  cpuThreads: number;
  ramGbApprox: number | null;
  gpuRenderer: string | null;
  gpuVendor: GpuVendor | null;
  screenResolution: string;
  osLabel: string;
  language: string;
  timezone: string;
}

export interface ModelRecommendation {
  id: string;
  name: string;
  family: string;
  paramsLabel: string;
  quantization: string;
  requiredVramGb: number;
  recommendedContext: number;
  gpuLayers: string;
  fitStatus: 'optimal' | 'tight' | 'cpu_offload' | 'too_large';
  fitLabel: string;
  polishStrength: string;
  useCase: string;
  pullCommand: string;
  estimatedTokPerSec: string;
}

export interface LocalAgentConfig {
  provider: LocalProviderType;
  endpointUrl: string;
  model: string;
  temperature: number;
  maxContext: number;
  allowPrivateLan: boolean;
  systemPromptExtra: string;
  spendingLimitPln: number;
}

export interface EndpointValidationResult {
  valid: boolean;
  normalizedUrl: string;
  isLoopback: boolean;
  isPrivateLan: boolean;
  warning?: string;
  error?: string;
}

export interface ScanFinding {
  id: string;
  severity: AuditSeverity;
  category: string;
  title: string;
  detail: string;
  recommendation: string;
  matchedExcerpt: string;
}

export interface ProjectAuditItem {
  id: string;
  area: string;
  file: string;
  severity: AuditSeverity;
  status: 'safe' | 'advisory' | 'protected';
  summary: string;
  detail: string;
  action: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  actionType: 'read_only' | 'draft_local' | 'open_app' | 'file_write' | 'external_send' | 'system_shutdown';
  riskLevel: ActionRiskLevel;
  status: TaskStatus;
  createdAt: string;
  source: 'user' | 'local_agent' | 'routine';
  requiresApproval: boolean;
  note?: string;
}

export interface MemoryRecord {
  id: string;
  title: string;
  content: string;
  category: 'preference' | 'hardware' | 'project' | 'decision' | 'security';
  confirmed: boolean;
  updatedAt: string;
}

export interface RoutineConfig {
  timezone: string;
  personalStart: string;
  personalEnd: string;
  prepTime: string;
  workStart: string;
  focusCheckTime: string;
  quietMode: boolean;
  disciplineMode: 'disabled' | 'gentle' | 'contextual';
  autoShutdownAllowed: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  source: 'local_llm' | 'fast_path' | 'notice';
  modelName?: string;
  durationMs?: number;
}
