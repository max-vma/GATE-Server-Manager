import { useEffect, useState } from 'react'
import { FileCode2, RotateCcw, Save, Search, Upload, Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { sandboxOptions, type SandboxCategory } from '../../../shared/sandbox'
import { useResource } from '../hooks/use-resource'
import { useDirty } from '../hooks/use-dirty'
import { useAppStore, perform, unwrap } from '../stores/app'
import { Button } from '../components/ui/button'
import { Switch } from '../components/ui/switch'
import { Empty, Loading, Notice, PageTitle, Panel } from '../components/common'
const categories: Record<SandboxCategory, string> = { players: 'Игроки и персонажи', survival: 'Выживание', enemies: 'Противники', resources: 'Ресурсы', world: 'Мир', building: 'Строительство', other: 'Прочее' }
export function SandboxPage(): React.JSX.Element {
  const snapshot = useAppStore((s) => s.snapshot)!
  if (!snapshot.installation.directory) return <Empty title="Сначала выберите папку сервера" />
  return <SandboxEditor />
}
function SandboxEditor(): React.JSX.Element {
  const { data, loading, reload } = useResource(window.api.sandbox.get); const { t, i18n } = useTranslation()
  const [changes, setChanges] = useState<Record<string, number | boolean>>({}), [search, setSearch] = useState(''), [category, setCategory] = useState('all'), [raw, setRaw] = useState(false), [saving, setSaving] = useState(false)
  const snapshot = useAppStore((s) => s.snapshot)!
  const active = ['starting', 'running', 'stopping', 'unknown'].includes(snapshot.server.status)
  const dirty = Object.keys(changes).length > 0; useDirty(dirty)
  useEffect(() => { setChanges({}) }, [data])
  const options = sandboxOptions.filter((o) => (category === 'all' || o.category === category) && `${o.key} ${o.label} ${o.description}`.toLowerCase().includes(search.toLowerCase()))
  async function save(): Promise<void> { if (!data) return; setSaving(true); try { await unwrap(window.api.sandbox.save({ revision: data.revision, values: changes })); await reload(); toast.success(t('Изменения сохранены')) } catch { /* Revision conflicts retain edits. */ } finally { setSaving(false) } }
  return <><PageTitle eyebrow="CONFIGURATION / SANDBOX" title={t('Параметры мира')} description={`${snapshot.config.world} / SandboxSettings.ini`} actions={<><Button variant="secondary" disabled={active || dirty} onClick={() => { void perform(() => window.api.sandbox.import(), false).then(() => reload()) }}><Upload size={15} />{t('Импорт')}</Button><Button variant="secondary" onClick={() => { void perform(() => window.api.sandbox.export(), false) }}><Download size={15} />{t('Экспорт')}</Button></>} />{active && <Notice>{t('Остановите сервер перед изменением мира.')}</Notice>}
    <div className="filter-bar"><div className="search-input"><Search size={15} /><input placeholder={t('Поиск параметров…')} value={search} onChange={(e) => setSearch(e.target.value)} /></div><select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t('Все категории')}><option value="all">{t('Все категории')}</option>{Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select><Button variant={raw ? 'secondary' : 'ghost'} onClick={() => setRaw(!raw)}><FileCode2 size={15} />{t('Исходный INI')}</Button></div>
    {loading ? <Loading /> : !data ? <Empty title={t('Нет данных')} action={<Button onClick={() => { void reload() }}>{t('Повторить')}</Button>} /> : raw ? <Panel title={t('Исходный INI')}><pre className="raw-ini">{data.source || '[SandboxSettings]'}</pre><small className="muted">{t('Показана сохранённая версия файла; несохранённые изменения видны в редакторе.')}</small></Panel> : <div className="sandbox-list">{options.map((option) => {
      const stored = data.values[option.key]
      const original = stored !== undefined ? option.type === 'boolean' ? stored.toLowerCase() === 'true' : Number(stored) : option.defaultValue
      const value = changes[option.key] ?? original
      const modified = Object.hasOwn(changes, option.key)
      const label = i18n.language === 'en' ? option.key.replace(/([a-z])([A-Z])/g, '$1 $2') : option.label
      const change = (next: number | boolean): void => setChanges((previous) => { const updated = { ...previous }; if (next === original && stored !== undefined) delete updated[option.key]; else updated[option.key] = next; return updated })
      return <div className={`sandbox-row ${modified ? 'modified' : ''}`} key={option.key}><div className="sandbox-label"><label htmlFor={option.key}>{label}{modified && <span className="changed-dot" />}</label><code>{option.key}</code><p>{i18n.language === 'en' ? label : option.description}</p><small>{t('По умолчанию')}: <span className="mono">{String(option.defaultValue)}</span>{modified && <> · {t('Изменено')}: <span className="mono">{String(original)} → {String(value)}</span></>}</small></div><div className="sandbox-input">{option.type === 'boolean' ? <Switch id={option.key} checked={Boolean(value)} disabled={active} onCheckedChange={change} /> : option.type === 'select' ? <select id={option.key} value={Number(value)} disabled={active} onChange={(e) => change(Number(e.target.value))}>{option.options?.map((o) => <option key={o.value} value={o.value}>{i18n.language === 'en' ? String(o.value) : o.label}</option>)}</select> : <>{option.min !== undefined && option.max !== undefined && <input type="range" aria-label={label} min={option.min} max={option.max} step={0.05} value={Number(value)} disabled={active} onChange={(e) => change(Number(e.target.value))} />}<input id={option.key} type="number" min={option.min} max={option.max} step="any" value={Number.isFinite(Number(value)) ? Number(value) : ''} disabled={active} onChange={(e) => change(e.target.valueAsNumber)} /></>}<Button variant="ghost" size="icon" disabled={active} aria-label={`${t('Сбросить')} ${label}`} onClick={() => change(option.defaultValue)}><RotateCcw size={14} /></Button></div></div>
    })}</div>}
    <div className="sticky-save"><span className="muted">{dirty ? `${t('Изменено')}: ${Object.keys(changes).length}` : t('Неизвестные параметры и комментарии сохраняются.')}</span><div className="actions"><Button variant="secondary" disabled={active || raw} onClick={() => setChanges((previous) => ({ ...previous, ...Object.fromEntries(options.map((option) => [option.key, option.defaultValue])) }))}>{t('Сбросить категорию')}</Button><Button disabled={!dirty || active || saving} onClick={() => { void save() }}><Save size={15} />{t('Сохранить')}</Button></div></div>
  </>
}
