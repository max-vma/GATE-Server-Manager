import { Network } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { api } from '../client'
import { Notice, PageTitle } from '../components/common'
import { Button } from '../components/ui/button'
import { useResource } from '../hooks/use-resource'
import { useSnapshot } from '../hooks/use-snapshot'
import { useAppStore } from '../stores/app'
import { ProcessCharts } from './dashboard-charts'
import { ServerHero } from './dashboard-hero'
import { DashboardLower, DashboardMetrics } from './dashboard-panels'

export function DashboardPage(): React.JSX.Element {
  const snapshot = useSnapshot()
  const history = useAppStore((s) => s.metrics)
  const logs = useAppStore((s) => s.logs)
  const { data: network } = useResource(api.network.get, 5000)
  const { t } = useTranslation()
  const metric = history.at(-1)

  return (
    <>
      <PageTitle
        eyebrow="OPERATIONS / OVERVIEW"
        title={t('Обзор комплекса')}
        description={t('Состояние сервера и телеметрия в реальном времени.')}
        actions={
          <Button variant="secondary" asChild>
            <Link to="/network">
              <Network size={15} />
              {t('Сетевая диагностика')}
            </Link>
          </Button>
        }
      />
      <ServerHero snapshot={snapshot} network={network} />
      {snapshot.installation.installed ? null : (
        <Notice>
          <div className="row between">
            <span>{t('Сервер не установлен')}</span>
            <Link to="/installation">{t('Установить сервер')} →</Link>
          </div>
        </Notice>
      )}
      <DashboardMetrics snapshot={snapshot} metric={metric} />
      <ProcessCharts history={history} />
      <DashboardLower logs={logs} />
    </>
  )
}
