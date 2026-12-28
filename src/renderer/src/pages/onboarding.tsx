import { Check } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import type { InstallationInfo } from '../../../shared/types'
import { api, isWeb } from '../client'
import { BackendPaths } from '../components/backend-paths'
import { Notice, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { useSnapshot } from '../hooks/use-snapshot'
import { perform, unwrap, useAppStore } from '../stores/app'
import { ConfigForm } from './configuration'
import { InstallationProgress } from './installation'
import { DirectoryStep, WelcomeStep, WizardSteps } from './onboarding-welcome'

interface OnboardingState {
  step: number
  installing: boolean
  setStep: (step: number) => void
  select: (existing: boolean) => Promise<void>
  install: () => Promise<void>
}

function initialStep(installation: InstallationInfo): number {
  if (installation.installed) return 3

  return installation.directory ? 1 : 0
}

function useOnboarding(): OnboardingState {
  const snapshot = useSnapshot()
  const [step, setStep] = useState(() => initialStep(snapshot.installation))
  const [installing, setInstalling] = useState(false)

  async function select(existing: boolean): Promise<void> {
    const selection = existing
      ? api.installation.detectExistingServer()
      : api.installation.selectDirectory()

    try {
      const selected = await unwrap(selection)

      if (!selected) return
      await useAppStore.getState().load()
      setStep(selected.existingServer ? 3 : 1)
    } catch {
      /* Central error dialog. */
    }
  }

  async function install(): Promise<void> {
    setStep(2)
    setInstalling(true)

    try {
      await unwrap(api.installation.install())
      await useAppStore.getState().load()
      setStep(3)
    } catch {
      /* Retain retry screen. */
    } finally {
      setInstalling(false)
    }
  }

  return { step, installing, setStep, select, install }
}

interface InstallStepProps {
  installing: boolean
  onBack: () => void
  onInstall: () => Promise<void>
}

function InstallStep({ installing, onBack, onInstall }: InstallStepProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="wizard-content">
      <div className="step-number mono">02 / DEPLOYMENT</div>
      <h1>{t('Развёртывание сервера')}</h1>
      <p>{t('Скачивание SteamCMD → anonymous login → загрузка → проверка файлов.')}</p>
      <Panel>
        <InstallationProgress />
      </Panel>
      {installing ? null : (
        <div className="actions">
          <Button variant="secondary" onClick={onBack}>
            {t('Назад')}
          </Button>
          <Button
            onClick={() => {
              void onInstall()
            }}
          >
            {t('Повторить')}
          </Button>
        </div>
      )}
    </div>
  )
}

function ConfigStep({ onSaved }: { onSaved: () => void }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="wizard-content wide">
      <div className="step-number mono">03 / CONFIGURATION</div>
      <h1>{t('Подготовка комплекса')}</h1>
      <Panel>
        <ConfigForm onSaved={onSaved} />
      </Panel>
    </div>
  )
}

function CompleteStep({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { t } = useTranslation()
  const navigate = useNavigate()

  function start(): void {
    void perform(() => api.server.start()).then(() => {
      onClose()
      void navigate('/')
    })
  }

  return (
    <div className="wizard-content wizard-complete">
      <div className="complete-mark">
        <Check size={32} />
      </div>
      <div className="eyebrow">INITIALIZATION COMPLETE</div>
      <h1>{t('Можно начинать исследование')}</h1>
      <p>
        {t(
          'Сервер установлен. При первом запуске будет создан мир. Готовность будет проверена через Steam Query.',
        )}
      </p>
      <Notice>
        {t(
          'Перед завершением процесса сохраняйте мир через меню администратора в игре. Автоматическое сохранение при остановке не подтверждено.',
        )}
      </Notice>
      <div className="actions">
        <Button variant="secondary" onClick={onClose}>
          {t('Перейти к панели')}
        </Button>
        <Button onClick={start}>{t('Запустить')}</Button>
      </div>
    </div>
  )
}

export function Onboarding({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { step, installing, setStep, select, install } = useOnboarding()
  const { t } = useTranslation()
  const snapshot = useSnapshot()

  return (
    <div className="onboarding">
      <div className="wizard-top">
        <span className="eyebrow">GATE / INITIALIZATION PROTOCOL</span>
        <Button variant="ghost" size="sm" onClick={onClose} disabled={installing}>
          {t('Перейти к панели')}
        </Button>
      </div>
      <WizardSteps step={step} />
      {step === 0 && isWeb() ? <BackendPaths /> : null}
      {step === 0 && !isWeb() ? <WelcomeStep onSelect={select} /> : null}
      {step === 1 ? (
        <DirectoryStep
          info={snapshot.installation}
          onBack={() => setStep(0)}
          onSelect={() => select(false)}
          onInstall={install}
        />
      ) : null}
      {step === 2 ? (
        <InstallStep installing={installing} onBack={() => setStep(1)} onInstall={install} />
      ) : null}
      {step === 3 ? <ConfigStep onSaved={() => setStep(4)} /> : null}
      {step === 4 ? <CompleteStep onClose={onClose} /> : null}
    </div>
  )
}
