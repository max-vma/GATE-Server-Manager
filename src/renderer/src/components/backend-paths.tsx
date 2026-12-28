import { useTranslation } from 'react-i18next'

import { Notice } from './common'

export function BackendPaths(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Notice>
      {t(
        'Каталоги находятся на backend, не в браузере. В локальном backend.json задайте installDirectory для новой установки в пустую папку или serverDirectory для существующего сервера; backupDirectory — для архивов. Перезапустите backend. Папки ОС и данные менеджера использовать нельзя.',
      )}
    </Notice>
  )
}
