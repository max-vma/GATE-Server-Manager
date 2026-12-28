import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { api } from '../client'
import { confirmAction } from '../client/dialogs'
import { useAppStore } from '../stores/app'

export function useAppEvents(language: string | undefined): void {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()

  useEffect(() => {
    const off = useAppStore.getState().subscribe()

    void useAppStore.getState().load()

    return off
  }, [])

  useEffect(() => {
    if (!language) return
    void i18n.changeLanguage(language)
    document.documentElement.lang = language
  }, [language, i18n])

  useEffect(
    () =>
      api.app.onNavigate((route) => {
        void (async () => {
          if (
            !useAppStore.getState().dirty ||
            (await confirmAction(t('Есть несохранённые изменения. Покинуть страницу?')))
          ) {
            void navigate(route)
          }
        })()
      }),
    [navigate, t],
  )
}
