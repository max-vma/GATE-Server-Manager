import { Check, ChevronRight, Download, FolderOpen, HardDrive, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { InstallationInfo } from '../../../shared/types'
import { Notice, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { bytes } from '../lib/utils'

const STEPS = ['Добро пожаловать', 'Директория', 'Установка', 'Конфигурация', 'Готово']

function stepClassName(index: number, current: number): string {
  if (index === current) return 'current'

  return index < current ? 'complete' : ''
}

export function WizardSteps({ step }: { step: number }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="wizard-steps">
      {STEPS.map((label, index) => (
        <div key={label} className={stepClassName(index, step)}>
          <span>{index < step ? <Check size={13} /> : `0${index + 1}`}</span>
          {t(label)}
        </div>
      ))}
    </div>
  )
}

function WelcomeArt(): React.JSX.Element {
  return (
    <div className="welcome-art">
      <div className="gate-symbol large">
        <i />
        <i />
        <i />
      </div>
      <div className="art-label mono">
        FACILITY CONTROL
        <br />
        LOCAL OPERATIONS / 01
      </div>
      <div className="art-grid" />
    </div>
  )
}

export function WelcomeStep({
  onSelect,
}: {
  onSelect: (existing: boolean) => Promise<void>
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="welcome">
      <WelcomeArt />
      <div className="welcome-copy">
        <div className="eyebrow">{t('ВАШ КОМПЛЕКС. ВАШИ ПРАВИЛА.')}</div>
        <h1>
          {t('Центр управления')}
          <br />
          <span>{t('исследовательским комплексом')}</span>
        </h1>
        <p>
          {t(
            'Установите выделенный сервер Abiotic Factor, настройте мир и пригласите коллег. Всё управление — на вашем компьютере.',
          )}
        </p>
        <div className="welcome-features">
          <span>
            <HardDrive size={17} />
            {t('Локальное хранение')}
          </span>
          <span>
            <ShieldCheck size={17} />
            {t('Без аккаунта и облака')}
          </span>
        </div>
        <Button
          onClick={() => {
            void onSelect(false)
          }}
        >
          <Download size={16} />
          {t('Установить сервер')}
          <ChevronRight size={16} />
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            void onSelect(true)
          }}
        >
          <FolderOpen size={16} />
          {t('Подключить существующий сервер')}
        </Button>
        <small>{t('Неофициальное приложение. Не связано с Deep Field Games или Valve.')}</small>
      </div>
    </div>
  )
}

interface DirectoryStepProps {
  info: InstallationInfo
  onBack: () => void
  onSelect: () => Promise<void>
  onInstall: () => Promise<void>
}

export function DirectoryStep({
  info,
  onBack,
  onSelect,
  onInstall,
}: DirectoryStepProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="wizard-content">
      <div className="step-number mono">01 / STORAGE</div>
      <h1>{t('Место для вашего сервера')}</h1>
      <p>
        {t(
          'Выбрана папка с правами записи. Размер загрузки определяет Steam; оставьте запас для обновлений и миров.',
        )}
      </p>
      <Panel>
        <div className="path-box">
          <FolderOpen size={25} />
          <code>{info.directory}</code>
          <Button
            variant="secondary"
            onClick={() => {
              void onSelect()
            }}
          >
            {t('Изменить')}
          </Button>
        </div>
        <div className="row between">
          <span>{t('Свободное место')}</span>
          <strong className="mono">{bytes(info.freeBytes)}</strong>
        </div>
      </Panel>
      <Notice>
        {t(
          'SteamCMD и игровые файлы будут загружены из Steam после нажатия кнопки. Учётная запись Steam не требуется.',
        )}
      </Notice>
      <div className="actions">
        <Button variant="secondary" onClick={onBack}>
          {t('Назад')}
        </Button>
        <Button
          onClick={() => {
            void onInstall()
          }}
        >
          <Download size={16} />
          {t('Начать установку')}
        </Button>
      </div>
    </div>
  )
}
