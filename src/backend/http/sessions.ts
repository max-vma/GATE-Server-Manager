import { invariant } from '../../main/utils/errors'
import { equalToken, randomToken } from './auth-store'

export interface Session {
  id: string
  csrf: string
  expires: number
  device?: string
}

export function cookieValue(cookie: string | undefined, name: string): string | undefined {
  const values = cookie
    ?.split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`))

  return values?.length === 1 ? values[0].slice(name.length + 1) : undefined
}

export class Sessions {
  private items = new Map<string, Session>()

  private attempts: number[] = []

  private authenticating = false

  loginAttempt(): void {
    this.attempts = this.attempts.filter((time) => time > Date.now() - 60_000)
    invariant(this.attempts.length < 5 && !this.authenticating, 'RATE_LIMIT', 'Try again later.')
    this.attempts.push(Date.now())
    this.authenticating = true
  }

  loginFinished(): void {
    this.authenticating = false
  }

  create(device?: string): Session {
    for (const [id, session] of this.items) {
      if (session.expires <= Date.now()) {
        this.items.delete(id)
      }
    }

    invariant(this.items.size < 32, 'RATE_LIMIT', 'Session limit reached.')
    const session = {
      id: randomToken(),
      csrf: randomToken(),
      expires: Date.now() + 8 * 3600_000,
      device,
    }

    this.items.set(session.id, session)

    return session
  }

  get(cookie: string | undefined): Session {
    const id = cookieValue(cookie, 'gate_session')
    const session = id ? this.items.get(id) : undefined

    invariant(session && session.expires > Date.now(), 'UNAUTHORIZED', 'Authentication required.')

    return session
  }

  csrf(session: Session, token: unknown): void {
    invariant(
      typeof token === 'string' && equalToken(token, session.csrf),
      'CSRF',
      'CSRF check failed.',
    )
  }

  remove(session: Session): void {
    this.items.delete(session.id)
  }

  removeDevice(device: string): void {
    for (const session of this.items.values()) {
      if (session.device === device) {
        this.items.delete(session.id)
      }
    }
  }

  valid(session: Session): boolean {
    return this.items.has(session.id) && session.expires > Date.now()
  }
}
