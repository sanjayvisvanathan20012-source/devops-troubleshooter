export type RiskLevel = 'low' | 'medium' | 'high'

export type CommandKind = 'diagnostic' | 'state-changing'

export type ExampleCategory = 'Linux' | 'Docker' | 'Git' | 'Networking'

export type TroubleshootStatus = 'idle' | 'loading' | 'success' | 'error'

export interface CommandFlag {
  flag: string
  description: string
}

export interface TroubleshootResult {
  summary: string
  command: string
  commandKind: CommandKind
  explanation: string
  flags: CommandFlag[]
  riskLevel: RiskLevel
  warnings: string[]
  rollback: string
  verificationSteps: string[]
  isDemo: boolean
}

export interface TroubleshootClarification {
  kind: 'clarification'
  message: string
  questions: string[]
  isDemo: boolean
}

export interface TroubleshootRefusal {
  kind: 'refusal'
  message: string
  isDemo: boolean
}

export type TroubleshootOutcome =
  | ({ kind: 'command' } & TroubleshootResult)
  | TroubleshootClarification
  | TroubleshootRefusal

export interface TroubleshootCommandPayload {
  kind: 'command'
  summary: string
  command: string
  commandKind: CommandKind
  explanation: string
  flags: CommandFlag[]
  riskLevel: RiskLevel
  warnings: string[]
  rollback: string
  verificationSteps: string[]
}

export interface TroubleshootClarificationPayload {
  kind: 'clarification'
  message: string
  questions: string[]
}

export interface TroubleshootRefusalPayload {
  kind: 'refusal'
  message: string
}

export type TroubleshootApiResponse =
  | TroubleshootCommandPayload
  | TroubleshootClarificationPayload
  | TroubleshootRefusalPayload

export interface ExamplePrompt {
  id: 'linux-permission' | 'docker-restart' | 'git-merge' | 'networking-port'
  category: ExampleCategory
  label: string
  prompt: string
}

export interface TroubleshootRequest {
  input: string
  signal?: AbortSignal
}
