/// <reference types="vite/client" />

interface Navigator {
  requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<MIDIAccess>
}

interface MIDIOutput {
  id: string
  name?: string
  manufacturer?: string
  state: 'connected' | 'disconnected'
  connection: 'open' | 'closed' | 'pending'
  send(data: Iterable<number>, timestamp?: number): void
  open(): Promise<MIDIPort>
}

interface MIDIOutputMap {
  values(): IterableIterator<MIDIOutput>
}

interface MIDIAccess extends EventTarget {
  outputs: MIDIOutputMap
}

interface MIDIPort {
  readonly type?: 'input' | 'output'
}
