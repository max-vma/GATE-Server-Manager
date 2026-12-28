import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'

import { confirmAction } from './client/dialogs'
import { ErrorDialog, Loading } from './components/common'
import { BootScreen, MainContent, Sidebar, Topbar } from './components/layout'
import { useAppEvents } from './hooks/use-app-events'
import { routeTitle } from './navigation'
import { useAppStore } from './stores/app'

export function App(): React.JSX.Element {
  return (
    <Suspense fallback={<Loading />}>
      <ApplicationView />
    </Suspense>
  )
}

function ApplicationView(): React.JSX.Element {
  const snapshot = useAppStore((s) => s.snapshot)
  const dirty = useAppStore((s) => s.dirty)
  const [onboarded, setOnboarded] = useState(false)
  const { t } = useTranslation()
  const location = useLocation()

  useAppEvents(snapshot?.settings.language)

  if (!snapshot) return <BootScreen />

  const closeOnboarding = (): void => {
    void (async () => {
      if (!dirty || (await confirmAction(t('Есть несохранённые изменения. Покинуть страницу?')))) {
        setOnboarded(true)
      }
    })()
  }

  return (
    <div className="app-shell">
      <Sidebar snapshot={snapshot} dirty={dirty} onNavigate={() => setOnboarded(true)} />
      <div className="workspace">
        <Topbar snapshot={snapshot} title={routeTitle(location.pathname)} />
        <MainContent
          snapshot={snapshot}
          onboarded={onboarded}
          onCloseOnboarding={closeOnboarding}
        />
      </div>
      <ErrorDialog />
    </div>
  )
}
