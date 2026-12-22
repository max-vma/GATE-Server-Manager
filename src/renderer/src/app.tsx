import { lazy, Suspense, useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Activity, Archive, Database, Download, FlaskConical, LayoutDashboard, Network, Settings2, SlidersHorizontal, Terminal, Users, CircleHelp, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { motion } from 'motion/react'
import { useAppStore } from './stores/app'
import { ErrorDialog, Loading, Notice, Status } from './components/common'
const DashboardPage = lazy(() => import('./pages/dashboard').then((m) => ({ default: m.DashboardPage })))
const ConsolePage = lazy(() => import('./pages/console').then((m) => ({ default: m.ConsolePage })))
const ConfigurationPage = lazy(() => import('./pages/configuration').then((m) => ({ default: m.ConfigurationPage })))
const InstallationPage = lazy(() => import('./pages/installation').then((m) => ({ default: m.InstallationPage })))
const Onboarding = lazy(() => import('./pages/installation').then((m) => ({ default: m.Onboarding })))
const SandboxPage = lazy(() => import('./pages/sandbox').then((m) => ({ default: m.SandboxPage })))
const BackupsPage = lazy(() => import('./pages/data').then((m) => ({ default: m.BackupsPage })))
const WorldsPage = lazy(() => import('./pages/data').then((m) => ({ default: m.WorldsPage })))
const PlayersPage = lazy(() => import('./pages/players').then((m) => ({ default: m.PlayersPage })))
const SettingsPage = lazy(() => import('./pages/settings').then((m) => ({ default: m.SettingsPage })))
const NetworkPage = lazy(() => import('./pages/network').then((m) => ({ default: m.NetworkPage })))
import { Button } from './components/ui/button'
const navigation = [
  { label: 'УПРАВЛЕНИЕ', items: [{ path: '/', label: 'Обзор', icon: LayoutDashboard }, { path: '/console', label: 'Консоль', icon: Terminal }, { path: '/players', label: 'Игроки', icon: Users }] },
  { label: 'КОНФИГУРАЦИЯ', items: [{ path: '/configuration', label: 'Настройки сервера', icon: Settings2 }, { path: '/sandbox', label: 'Параметры мира', icon: FlaskConical }, { path: '/worlds', label: 'Сохранения', icon: Database }, { path: '/backups', label: 'Резервные копии', icon: Archive }] },
  { label: 'СИСТЕМА', items: [{ path: '/installation', label: 'Установка и обновления', icon: Download }, { path: '/network', label: 'Сетевая диагностика', icon: Network }, { path: '/settings', label: 'Настройки приложения', icon: SlidersHorizontal }] },
]
export function App(): React.JSX.Element { return <Suspense fallback={<Loading />}><ApplicationView /></Suspense> }
function ApplicationView(): React.JSX.Element {
  const snapshot = useAppStore((s) => s.snapshot), busy = useAppStore((s) => s.busy), dirty = useAppStore((s) => s.dirty)
  const [onboarded, setOnboarded] = useState(false)
  const { t, i18n } = useTranslation(); const location = useLocation(); const navigate = useNavigate()
  const language = snapshot?.settings.language
  useEffect(() => { const off = useAppStore.getState().subscribe(); void useAppStore.getState().load(); return off }, [])
  useEffect(() => { if (language) { void i18n.changeLanguage(language); document.documentElement.lang = language } }, [language, i18n])
  useEffect(() => window.api.app.onNavigate((route) => { if (!useAppStore.getState().dirty || window.confirm(t('Есть несохранённые изменения. Покинуть страницу?'))) navigate(route) }), [navigate, t])
  const title = navigation.flatMap((g) => g.items).find((item) => item.path === location.pathname)?.label ?? 'Обзор'
  if (!snapshot) return <div className="boot-screen"><div className="gate-symbol"><i /><i /><i /></div><h1>GATE</h1><Loading /><Button variant="secondary" onClick={() => { void useAppStore.getState().load() }}>{t('Повторить')}</Button><ErrorDialog /></div>
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="gate-symbol"><i /><i /><i /></div><div><strong>GATE<span className="brand-dot">.</span></strong><span>SERVER MANAGER</span></div></div><div className="active-server"><span className="micro">{t('ЛОКАЛЬНЫЙ УЗЕЛ')}</span><div><i className={`tiny-dot ${snapshot.server.ready ? 'online' : ''}`} /><strong>{snapshot.installation.directory ? snapshot.config.name : t('Нет подключённого сервера')}</strong></div><span className="mono micro">ABIOTIC FACTOR</span></div><nav aria-label={t('Основная навигация')}>{navigation.map((group) => <div className="nav-group" key={group.label}><h2>{t(group.label)}</h2>{group.items.map((item) => <NavLink key={item.path} to={item.path} end={item.path === '/'} onClick={(event) => { if (dirty && !window.confirm(t('Есть несохранённые изменения. Покинуть страницу?'))) event.preventDefault(); else setOnboarded(true) }}><item.icon size={17} strokeWidth={1.7} /><span>{t(item.label)}</span></NavLink>)}</div>)}</nav><div className="sidebar-bottom"><div className="row between"><span className="mono">v{snapshot.app.version}</span><CircleHelp size={14} /></div><Status status={snapshot.server.status} /><span className="sidebar-footnote">LOCAL CONTROL. NO CLOUD.</span></div></aside><div className="workspace"><header className="topbar"><div className="breadcrumb"><span>GATE</span><span className="slash">/</span><strong>{t(title)}</strong></div><div className="topbar-right">{!!busy && <LoaderCircle size={14} className="spin accent" />}<span className="micro"><Activity size={13} /> LOCAL SESSION</span><div className="topbar-divider" /><Status status={snapshot.server.status} /></div></header><main className="main-content">{snapshot.app.settingsRecovered && <Notice>{t('Настройки восстановлены после повреждения. Проверьте значения перед запуском.')}</Notice>}{!onboarded && !snapshot.installation.installed ? <Onboarding onClose={() => { if (!dirty || window.confirm(t('Есть несохранённые изменения. Покинуть страницу?'))) setOnboarded(true) }} /> : <motion.div key={location.pathname} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.14 }} className="page-content"><Routes><Route path="/" element={<DashboardPage />} /><Route path="/console" element={<ConsolePage />} /><Route path="/players" element={<PlayersPage />} /><Route path="/configuration" element={<ConfigurationPage />} /><Route path="/sandbox" element={<SandboxPage />} /><Route path="/worlds" element={<WorldsPage />} /><Route path="/backups" element={<BackupsPage />} /><Route path="/installation" element={<InstallationPage />} /><Route path="/network" element={<NetworkPage />} /><Route path="/settings" element={<SettingsPage />} /><Route path="*" element={<DashboardPage />} /></Routes></motion.div>}<footer className="workspace-footer"><span>GATE OPERATIONS TERMINAL</span><span>ABIOTIC FACTOR · UNOFFICIAL SERVER MANAGER</span></footer></main></div><ErrorDialog /></div>
}
