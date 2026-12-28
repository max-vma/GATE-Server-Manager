import natUpnp from 'nat-upnp'

const TIMEOUT_MS = 5000

export async function withUpnp<T>(
  operation: (
    client: ReturnType<typeof natUpnp.createClient>,
    done: (error: Error | null | undefined, value: T) => void,
  ) => void,
): Promise<T> {
  const client = natUpnp.createClient()

  try {
    return await new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('UPnP: timeout')), TIMEOUT_MS)

      try {
        operation(client, (error, value) => {
          clearTimeout(timer)
          if (error) reject(error)
          else resolve(value)
        })
      } catch (error) {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  } finally {
    client.close()
  }
}
