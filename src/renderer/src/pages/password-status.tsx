import { useTranslation } from 'react-i18next'

import { isWeb } from '../client'
import { confirmAction } from '../client/dialogs'
import { http } from '../client/transport'
import { Button } from '../components/ui/button'
import { useSnapshot } from '../hooks/use-snapshot'
import { perform } from '../stores/app'

export function PasswordStatus({ disabled }: { disabled: boolean }): React.JSX.Element | null {
  const snapshot = useSnapshot()
  const { t } = useTranslation()

  if (!isWeb()) {
    return null
  }

  return (
    <div className="field">
      <small>
        {t(
          snapshot.app.passwordSet
            ? 'Пароль задан. Пустое поле сохраняет текущий пароль.'
            : 'Пароль не задан. Пустое поле оставляет его без изменений.',
        )}
      </small>
      <Button
        disabled={disabled}
        type="button"
        variant="secondary"
        onClick={() => {
          void confirmAction(
            'Очистить пароль сервера? Сервер станет доступен без пароля после следующего запуска.',
          ).then((confirmed) => {
            if (confirmed) {
              void perform(() =>
                http.command('web.password.change', { action: 'clear', confirmed: true }),
              )
            }
          })
        }}
      >
        {t('Очистить пароль')}
      </Button>
    </div>
  )
}
