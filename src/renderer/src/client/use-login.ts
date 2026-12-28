import { useState } from 'react'

import { refreshResources, useConnection } from './state'
import { http } from './transport'

export function useLogin() {
  const { configured, status } = useConnection()
  const [password, setPassword] = useState('')
  const [token, setToken] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const [remember, setRemember] = useState(false)

  async function submit(): Promise<void> {
    setPending(true)
    setError(false)

    try {
      await http.login(password, configured ? undefined : token, remember)
      setPassword('')
      setToken('')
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
    token,
    setToken,
    pending,
    error,
    submit,
    remember,
    setRemember,
  }
}
