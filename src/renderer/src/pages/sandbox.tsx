import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import type { SandboxOption } from '../../../shared/sandbox'
import { isServerActive, type SandboxDocument, type Snapshot } from '../../../shared/types'
import { api } from '../client'
import { Empty, Notice } from '../components/common'
import { useDirty } from '../hooks/use-dirty'
import { useResource } from '../hooks/use-resource'
import { useSnapshot } from '../hooks/use-snapshot'
import { unwrap } from '../stores/app'
import { SandboxFilter, SandboxFooter, SandboxHeader } from './sandbox-controls'
import { filterOptions, type SandboxEditing, type SandboxValues } from './sandbox-model'
import { SandboxContent } from './sandbox-rows'

async function persistSandbox(
  data: SandboxDocument,
  changes: SandboxValues,
  reload: () => Promise<void>,
): Promise<boolean> {
  try {
    await unwrap(api.sandbox.save({ revision: data.revision, world: data.world, values: changes }))
    await reload()

    return true
  } catch {
    return false
  }
}

interface SandboxEditorModel {
  snapshot: Snapshot
  data: SandboxDocument | null
  loading: boolean
  reload: () => Promise<void>
  active: boolean
  search: string
  setSearch: (value: string) => void
  category: string
  setCategory: (value: string) => void
  raw: boolean
  toggleRaw: () => void
  saving: boolean
  changes: SandboxValues
  count: number
  dirty: boolean
  options: SandboxOption[]
  update: (updater: (previous: SandboxValues) => SandboxValues) => void
  resetCategory: () => void
  save: () => Promise<void>
}

function useSandboxEditor(): SandboxEditorModel {
  const { data, loading, reload } = useResource(api.sandbox.get)
  const { t } = useTranslation()
  const snapshot = useSnapshot()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [raw, setRaw] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<SandboxEditing | null>(null)
  const changes: SandboxValues = editing && editing.data === data ? editing.values : {}
  const count = Object.keys(changes).length
  const dirty = count > 0
  const options = filterOptions(category, search)

  useDirty(dirty)

  function update(updater: (previous: SandboxValues) => SandboxValues): void {
    if (data) setEditing({ data, values: updater(changes) })
  }

  async function save(): Promise<void> {
    if (!data) return
    setSaving(true)

    try {
      if (await persistSandbox(data, changes, reload)) toast.success(t('Изменения сохранены'))
    } finally {
      setSaving(false)
    }
  }

  return {
    snapshot,
    data,
    loading,
    reload,
    active: isServerActive(snapshot.server.status),
    search,
    setSearch,
    category,
    setCategory,
    raw,
    toggleRaw: () => setRaw(!raw),
    saving,
    changes,
    count,
    dirty,
    options,
    update,
    resetCategory: () =>
      update((previous) => ({
        ...previous,
        ...Object.fromEntries(options.map((option) => [option.key, option.defaultValue])),
      })),
    save,
  }
}

export function SandboxPage(): React.JSX.Element {
  const snapshot = useSnapshot()

  if (!snapshot.installation.directory) return <Empty title="Сначала выберите папку сервера" />

  return <SandboxEditor />
}

function SandboxEditor(): React.JSX.Element {
  const model = useSandboxEditor()
  const { t } = useTranslation()

  return (
    <>
      <SandboxHeader
        world={model.snapshot.config.world}
        active={model.active}
        dirty={model.dirty}
        reload={model.reload}
      />
      {model.active ? <Notice>{t('Остановите сервер перед изменением мира.')}</Notice> : null}
      <SandboxFilter
        search={model.search}
        onSearch={model.setSearch}
        category={model.category}
        onCategory={model.setCategory}
        raw={model.raw}
        onToggleRaw={model.toggleRaw}
      />
      <SandboxContent
        data={model.data}
        loading={model.loading}
        options={model.options}
        active={model.active}
        changes={model.changes}
        onUpdate={model.update}
        reload={model.reload}
      />
      <SandboxFooter
        dirty={model.dirty}
        count={model.count}
        active={model.active}
        raw={model.raw}
        saving={model.saving}
        onResetCategory={model.resetCategory}
        onSave={model.save}
      />
    </>
  )
}
