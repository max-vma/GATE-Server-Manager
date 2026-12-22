import { RefreshCw, Save, Shield } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  type AdminDocument,
  isServerActive,
  type Player,
  type PlayersInfo,
} from '../../../shared/types'
import { Empty, Notice, PageTitle, Panel } from '../components/common'
import { Button } from '../components/ui/button'
import { useDirty } from '../hooks/use-dirty'
import { useResource } from '../hooks/use-resource'
import { useSnapshot } from '../hooks/use-snapshot'
import { duration, isNil } from '../lib/utils'
import { unwrap } from '../stores/app'

interface PlayerRow {
  key: string
  player: Player
}

interface AdminDraft {
  data: AdminDocument
  text: string
}

function playerRows(players: Player[]): PlayerRow[] {
  const counts = new Map<string, number>()

  return players.map((player) => {
    const base = `${player.name}:${player.time ?? ''}:${player.score ?? ''}`
    const seen = (counts.get(base) ?? 0) + 1

    counts.set(base, seen)

    return { key: `${base}:${seen}`, player }
  })
}

function PlayersHeader({ onReload }: { onReload: () => Promise<void> }): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PageTitle
      eyebrow="OPERATIONS / PERSONNEL"
      title={t('Игроки')}
      description={t('Данные Steam Server Query. Обновляются при работающем процессе.')}
      actions={
        <Button
          variant="secondary"
          onClick={() => {
            void onReload()
          }}
        >
          <RefreshCw size={15} />
          {t('Обновить')}
        </Button>
      }
    />
  )
}

function PlayersPanel({ data }: { data: PlayersInfo | null }): React.JSX.Element {
  const { t } = useTranslation()
  const rows = playerRows(data?.players ?? [])

  return (
    <Panel
      title={t('Игроки онлайн')}
      label={data && !isNil(data.count) ? `${data.count} / ${data.max ?? '—'}` : 'NO QUERY DATA'}
    >
      {rows.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>{t('Имя')}</th>
              <th>{t('Время подключения')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td>{row.player.name}</td>
                <td className="mono">
                  {isNil(row.player.time) ? t('Нет данных') : duration(row.player.time * 1000)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty title={t('Список игроков недоступен')}>
          {data?.available
            ? t(
                'Query ответил, но не предоставил имена игроков. Количество отображается только при наличии в ответе.',
              )
            : t(
                'Сервер не отвечает на Query. Имена, Steam ID и ping не подменяются вымышленными данными.',
              )}
        </Empty>
      )}
    </Panel>
  )
}

function AdminInfo(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div>
      <Shield size={25} className="accent" />
      <h3>SteamID64</h3>
      <p className="muted">
        {t(
          'Один 17-значный Steam ID на строку. Сохранение доступно только при остановленном сервере. Неизвестные секции Admin.ini сохраняются.',
        )}
      </p>
    </div>
  )
}

interface AdminFormProps {
  text: string
  valid: boolean
  dirty: boolean
  active: boolean
  saving: boolean
  onChange: (value: string) => void
  onSave: () => Promise<void>
}

function AdminForm({
  text,
  valid,
  dirty,
  active,
  saving,
  onChange,
  onSave,
}: AdminFormProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div>
      <textarea
        aria-label="SteamID64"
        className="mono"
        rows={5}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        disabled={active}
        placeholder="7656119…"
      />
      {valid ? null : (
        <p className="field-error">{t('Каждый Steam ID должен содержать 17 цифр.')}</p>
      )}
      <Button
        disabled={!dirty || !valid || active || saving}
        onClick={() => {
          void onSave()
        }}
      >
        <Save size={15} />
        {t('Сохранить')}
      </Button>
    </div>
  )
}

function AdminEditor(): React.JSX.Element {
  const { data, reload } = useResource(window.api.players.getAdmins)
  const { t } = useTranslation()
  const snapshot = useSnapshot()
  const [draft, setDraft] = useState<AdminDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const original = data?.moderators.join('\n') ?? ''
  const text = draft && draft.data === data ? draft.text : original
  const dirty = data !== null && text !== original
  const ids = text.split(/\s+/).filter(Boolean)
  const valid = ids.every((id) => /^\d{17}$/.test(id))
  const active = isServerActive(snapshot.server.status)

  useDirty(dirty)

  async function save(): Promise<void> {
    if (!data) return
    setSaving(true)

    try {
      await unwrap(window.api.players.saveAdmins({ revision: data.revision, moderators: ids }))
      await reload()
      toast.success(t('Изменения сохранены'))
    } catch {
      /* Central error dialog. */
    } finally {
      setSaving(false)
    }
  }

  function change(value: string): void {
    if (data) setDraft({ data, text: value })
  }

  return (
    <Panel title={t('Администраторы')} label="ADMIN.INI / MODERATORS">
      <div className="admin-editor">
        <AdminInfo />
        <AdminForm
          text={text}
          valid={valid}
          dirty={dirty}
          active={active}
          saving={saving}
          onChange={change}
          onSave={save}
        />
      </div>
    </Panel>
  )
}

export function PlayersPage(): React.JSX.Element {
  const { data, reload } = useResource(window.api.players.get)
  const snapshot = useSnapshot()
  const { t } = useTranslation()

  return (
    <>
      <PlayersHeader onReload={reload} />
      <PlayersPanel data={data} />
      {snapshot.installation.directory ? <AdminEditor /> : null}
      <Notice>
        {t(
          'Управление банами недоступно: формат файла и удалённые команды не подтверждены официальной документацией.',
        )}
      </Notice>
    </>
  )
}
