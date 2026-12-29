import { useState } from 'react'

import { refreshResources, useConnection } from './state'
import { http } from './transport'

export function useLogin() {
  const { configured, status } = useConnection()
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const [remember, setRemember] = useState(false)

  async function submit(): Promise<void> {
    setPending(true)
    setError(false)

    try {
      await http.login(password, remember)
      setPassword('')
      refreshResources()
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return {
    configured,
    status,
    password,
    setPassword,
    pending,
    error,
    submit,
    remember,
    setRemember,
  }
}
