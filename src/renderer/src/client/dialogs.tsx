import * as Dialog from '@radix-ui/react-dialog'
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '../components/ui/button'

interface Question {
  message: string
  resolve: (value: boolean) => void
}
let current: Question | null = null
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function confirmAction(message: string): Promise<boolean> {
  if (current) {
    return Promise.resolve(false)
  }

  return new Promise((resolve) => {
    current = { message, resolve }
    notify()
  })
}

function answer(value: boolean): void {
  current?.resolve(value)
  current = null
  notify()
}

export function ConfirmDialog(): React.JSX.Element {
  const question = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    () => current,
  )
  const { t } = useTranslation()

  return (
    <Dialog.Root
      open={Boolean(question)}
      onOpenChange={(open) => {
        if (!open) {
          answer(false)
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content">
          <Dialog.Title>{t('Подтверждение')}</Dialog.Title>
          <Dialog.Description>{t(question?.message ?? '')}</Dialog.Description>
          <div className="actions">
            <Button variant="secondary" onClick={() => answer(false)}>
              {t('Отмена')}
            </Button>
            <Button onClick={() => answer(true)}>{t('Подтвердить')}</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
