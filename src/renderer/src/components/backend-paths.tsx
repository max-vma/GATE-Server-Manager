import { useTranslation } from 'react-i18next'

import { Notice } from './common'

export function BackendPaths(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <Notice>
      {t(
        'Каталоги подготавливает backend автоматически. Здесь показаны фактические пути на компьютере сервера; браузер не выбирает локальные папки. Существующие данные не переносятся.',
      )}
    </Notice>
  )
}
