import { type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '../components/ui/button'
import { stopEvents } from './event-stream'
import { LoginFields } from './login-fields'
import { refreshResources, useConnection } from './state'
import { http } from './transport'
import { useLogin } from './use-login'

export function WebGate({ children }: { children: ReactNode }): React.JSX.Element {
  const { authenticated } = useConnection()
  const [started, setStarted] = useState(false)

  useEffect(() => {
    void http.authenticate().catch(() => {})

    const offline = (): void => {
      stopEvents()
      useConnection.setState({ status: 'disconnected' })
    }

    const online = (): void => {
      if (useConnection.getState().authenticated) {
        refreshResources()
      }
    }

    window.addEventListener('offline', offline)
    window.addEventListener('online', online)

    return () => {
      stopEvents()
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
    }
  }, [])

  if (authenticated && !started) {
    setStarted(true)
  }

  return (
    <>
      <div hidden={!authenticated}>{started ? children : null}</div>
      {!authenticated ? <LoginForm /> : null}
      {authenticated ? <ConnectionBar /> : null}
    </>
  )
}

function LoginForm(): React.JSX.Element {
  const model = useLogin()
  const { configured, status, pending, error, submit } = model
  const { t } = useTranslation()

  return (
    <main className="boot-screen">
      <h1>GATE</h1>
      <form
        className="config-form panel"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <h2>{t(configured ? 'Вход администратора' : 'Настройка администратора')}</h2>
        {status === 'expired' ? (
          <p>{t('Сессия истекла. Войдите снова; несохранённые поля остаются в этой вкладке.')}</p>
        ) : null}
        <LoginFields model={model} />
        {error ? (
          <p role="alert">
            {t(
              'Не удалось войти. Проверьте данные и соединение; после нескольких попыток подождите минуту.',
            )}
          </p>
        ) : null}
        <Button disabled={pending} type="submit">
          {t(configured ? 'Войти' : 'Создать администратора')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            void http.authenticate().catch(() => {})
          }}
        >
          {t('Повторить подключение')}
        </Button>
      </form>
    </main>
  )
}

function ConnectionBar(): React.JSX.Element {
  const { status } = useConnection()
  const { t } = useTranslation()

  return (
    <div className="connection-bar" role="status">
      <span>
        {t(
          status === 'connected'
            ? 'Backend подключён'
            : 'Соединение потеряно. Изменяющие команды не повторяются.',
        )}
      </span>
      {status !== 'connected' ? (
        <Button size="sm" onClick={() => refreshResources()}>
          {t('Подключиться снова')}
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          void http
            .request('/api/auth/logout', { method: 'POST' })
            .then(() => {
              stopEvents()
              http.session = undefined
              useConnection.setState({ authenticated: false, status: 'expired' })
            })
            .catch(() => {})
        }}
      >
        {t('Выйти')}
      </Button>
    </div>
  )
}
