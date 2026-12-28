import { useTranslation } from 'react-i18next'

import type { useLogin } from './use-login'

export function LoginFields({ model }: { model: ReturnType<typeof useLogin> }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <>
      {!model.configured ? (
        <label className="field">
          <span>{t('Локальный токен настройки')}</span>
          <input
            value={model.token}
            onChange={(event) => model.setToken(event.target.value)}
            autoComplete="off"
            required
          />
          <small>
            {t(
              'Прочитайте admin-setup-token в каталоге данных backend. Не передавайте токен в URL.',
            )}
          </small>
        </label>
      ) : null}
      <label className="field">
        <span>{t('Пароль администратора')}</span>
        <input
          type="password"
          autoComplete={model.configured ? 'current-password' : 'new-password'}
          minLength={12}
          maxLength={256}
          required
          value={model.password}
          onChange={(event) => model.setPassword(event.target.value)}
        />
      </label>
      <label className="field">
        <span>
          <input
            type="checkbox"
            aria-label={t('Запомнить вход на этом компьютере')}
            checked={model.remember}
            onChange={(event) => model.setRemember(event.target.checked)}
          />
          {t('Запомнить вход на этом компьютере')}
        </span>
        <small>
          {t('На 30 дней. Не включайте на общем компьютере. «Выйти» отзывает сохранённый вход.')}
        </small>
      </label>
    </>
  )
}
