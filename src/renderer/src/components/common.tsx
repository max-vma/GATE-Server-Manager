import * as Dialog from '@radix-ui/react-dialog'
import { Activity, AlertTriangle, Database, LoaderCircle, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { ServerStatus } from '../../../shared/types'
import { useAppStore } from '../stores/app'
import { Button } from './ui/button'

export function Status({ status }: { status: ServerStatus }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <span className={`status status-${status}`}>
      <i />
      {t(`status.${status}`)}
    </span>
  )
}

export function PageTitle({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string
  title: string
  description?: string
  actions?: ReactNode
}): React.JSX.Element {
  return (
    <div className="page-title">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </div>
  )
}

export function Panel({
  title,
  label,
  children,
  className = '',
  actions,
}: {
  title?: string
  label?: string
  children: ReactNode
  className?: string
  actions?: ReactNode
}): React.JSX.Element {
  return (
    <section className={`panel ${className}`}>
      {title ? (
        <div className="panel-heading">
          <h2>{title}</h2>
          {label ? <span className="micro mono">{label}</span> : null}
          {actions}
        </div>
      ) : null}
      <div className="panel-body">{children}</div>
    </section>
  )
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
}): React.JSX.Element {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Database size={25} strokeWidth={1.4} />
      </div>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  )
}

export function Notice({
  children,
  danger = false,
}: {
  children: ReactNode
  danger?: boolean
}): React.JSX.Element {
  return (
    <div className={`notice ${danger ? 'notice-danger' : ''}`}>
      <AlertTriangle size={17} />
      <div>{children}</div>
    </div>
  )
}

export function Loading(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="loading">
      <LoaderCircle className="spin" size={22} />
      <span>{t('Загрузка…')}</span>
    </div>
  )
}

export function ErrorDialog(): React.JSX.Element {
  const error = useAppStore((s) => s.error)
  const clear = useAppStore((s) => s.clearError)
  const { t } = useTranslation()

  return (
    <Dialog.Root
      open={Boolean(error)}
      onOpenChange={(open) => {
        if (!open) clear()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content">
          <Dialog.Title>
            <AlertTriangle size={20} />
            {t('Операция не выполнена')}
          </Dialog.Title>
          <Dialog.Description>
            {t(
              error?.code === 'EXTERNAL_CHANGE'
                ? 'Данные изменены в другой вкладке или внешней программой. Обновите страницу перед сохранением.'
                : (error?.message ?? ''),
            )}
          </Dialog.Description>
          <details>
            <summary>{t('Технические подробности')}</summary>
            <pre>
              {error?.code}
              {'\n'}
              {error?.details}
            </pre>
          </details>
          <div className="actions">
            <Button
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(`${error?.code}\n${error?.details}`)
              }}
            >
              {t('Копировать')}
            </Button>
            <Dialog.Close asChild>
              <Button>{t('Закрыть')}</Button>
            </Dialog.Close>
          </div>
          <Dialog.Close className="dialog-close" aria-label={t('Закрыть')}>
            <X size={18} />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Metric({
  title,
  value,
  unit,
  children,
}: {
  title: string
  value: string
  unit?: string
  children?: ReactNode
}): React.JSX.Element {
  return (
    <div className="metric">
      <div className="metric-title">
        <span>{title}</span>
        <Activity size={14} />
      </div>
      <div className="metric-value mono">
        {value}
        <small>{unit}</small>
      </div>
      <div className="metric-caption">{children}</div>
    </div>
  )
}
