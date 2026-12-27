const MAX_PENDING_LENGTH = 8192

// Never slice an unfinished line: doing so could expose a truncated secret later.
export class LogLineBuffer {
  private pending = ''

  constructor(private discarding = false) {}

  push(input: string): string[] {
    let text = input

    if (this.discarding) {
      const boundary = text.search(/[\r\n]/)

      if (boundary < 0) return []
      text = text.slice(boundary + 1)
      this.discarding = false
    }

    const lines = (this.pending + text).split(/[\r\n]+/)

    this.pending = lines.pop() ?? ''

    if (this.pending.length > MAX_PENDING_LENGTH) {
      this.pending = ''
      this.discarding = true
    }

    return lines
  }

  finish(): string {
    const text = this.discarding ? '' : this.pending

    this.pending = ''

    return text
  }
}
