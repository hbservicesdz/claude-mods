export type Handoff = {
  id: string
  at: number
  sessionId: string
  cwd: string
  doing: string
  next: string[]
  files: string[]
}

declare module 'claude-code' {
  interface PluginState {
    handoff: { list: Shaped<Handoff[]>; mine: string }
  }
}
