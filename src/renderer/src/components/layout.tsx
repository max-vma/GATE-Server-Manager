import { Activity, CircleHelp, LoaderCircle } from 'lucide-react'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router-dom'

import type { Snapshot } from '../../../shared/types'
import { navigation } from '../navigation'
import { AppRoutes, Onboarding } from '../routes'
import { useAppStore } from '../stores/app'
import { ErrorDialog, Loading, Notice, Status } from './common'
import { Button } from './ui/button'

export function GateSymbol({ large = false }: { large?: boolean }): React.JSX.Element {
  return (
    <div className={large ? 'gate-symbol large' : 'gate-symbol'}>
      <i />
      <i />
      <i />
    </div>
  )
}

export function BootScreen(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="boot-screen">
      <GateSymbol />
      <h1>GATE</h1>
      <Loading />
      <Button
        variant="secondary"
        onClick={() => {
          void useAppStore.getState().load()
        }}
      >
        {t('Повторить')}
      </Button>
      <ErrorDialog />
    </div>
  )
}

function ActiveServer({ snapshot }: { snapshot: Snapshot }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="active-server">
      <span className="micro">{t('ЛОКАЛЬНЫЙ УЗЕЛ')}</span>
      <div>
        <i className={`tiny-dot ${snapshot.server.ready ? 'online' : ''}`} />
        <strong>
          {snapshot.installation.directory ? snapshot.config.name : t('Нет подключённого сервера')}
        </strong>
      </div>
      <span className="mono micro">ABIOTIC FACTOR</span>
    </div>
  )
}

function SidebarNav({
  dirty,
  onNavigate,
}: {
  dirty: boolean
  onNavigate: () => void
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <nav aria-label={t('Основная навигация')}>
      {navigation.map((group) => (
        <div className="nav-group" key={group.label}>
          <h2>{t(group.label)}</h2>
          {group.items.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              onClick={(event) => {
                if (
                  !dirty ||
                  window.confirm(t('Есть несохранённые изменения. Покинуть страницу?'))
                ) {
                  onNavigate()

                  return
                }

                event.preventDefault()
              }}
            >
              <item.icon size={17} strokeWidth={1.7} />
              <span>{t(item.label)}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

function SidebarFooter({ snapshot }: { snapshot: Snapshot }): React.JSX.Element {
  return (
    <div className="sidebar-bottom">
      <div className="row between">
        <span className="mono">v{snapshot.app.version}</span>
        <CircleHelp size={14} />
      </div>
      <Status status={snapshot.server.status} />
      <span className="sidebar-footnote">LOCAL CONTROL. NO CLOUD.</span>
    </div>
  )
}

export function Sidebar({
  snapshot,
  dirty,
  onNavigate,
}: {
  snapshot: Snapshot
  dirty: boolean
  onNavigate: () => void
}): React.JSX.Element {
  return (
    <aside className="sidebar">
      <div className="brand">
        <GateSymbol />
        <div>
          <strong>
            GATE<span className="brand-dot">.</span>
          </strong>
          <span>SERVER MANAGER</span>
        </div>
      </div>
      <ActiveServer snapshot={snapshot} />
      <SidebarNav dirty={dirty} onNavigate={onNavigate} />
      <SidebarFooter snapshot={snapshot} />
    </aside>
  )
}

export function Topbar({
  snapshot,
  title,
}: {
  snapshot: Snapshot
  title: string
}): React.JSX.Element {
  const busy = useAppStore((s) => s.busy)
  const { t } = useTranslation()

  return (
    <header className="topbar">
      <div className="breadcrumb">
        <span>GATE</span>
        <span className="slash">/</span>
        <strong>{t(title)}</strong>
      </div>
      <div className="topbar-right">
        {busy > 0 ? <LoaderCircle size={14} className="spin accent" /> : null}
        <span className="micro">
          <Activity size={13} /> LOCAL SESSION
        </span>
        <div className="topbar-divider" />
        <Status status={snapshot.server.status} />
      </div>
    </header>
  )
}

export function MainContent({
  snapshot,
  onboarded,
  onCloseOnboarding,
}: {
  snapshot: Snapshot
  onboarded: boolean
  onCloseOnboarding: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const location = useLocation()

  return (
    <main className="main-content">
      {snapshot.app.settingsRecovered ? (
        <Notice>
          {t('Настройки восстановлены после повреждения. Проверьте значения перед запуском.')}
        </Notice>
      ) : null}
      {!onboarded && !snapshot.installation.installed ? (
        <Onboarding onClose={onCloseOnboarding} />
      ) : (
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14 }}
          className="page-content"
        >
          <AppRoutes />
        </motion.div>
      )}
      <footer className="workspace-footer">
        <span>GATE OPERATIONS TERMINAL</span>
        <span>ABIOTIC FACTOR · UNOFFICIAL SERVER MANAGER</span>
      </footer>
    </main>
  )
}
