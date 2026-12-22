import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'

const DashboardPage = lazy(() =>
  import('./pages/dashboard').then((module) => ({ default: module.DashboardPage })),
)
const ConsolePage = lazy(() =>
  import('./pages/console').then((module) => ({ default: module.ConsolePage })),
)
const ConfigurationPage = lazy(() =>
  import('./pages/configuration').then((module) => ({ default: module.ConfigurationPage })),
)
const InstallationPage = lazy(() =>
  import('./pages/installation').then((module) => ({ default: module.InstallationPage })),
)
const Onboarding = lazy(() =>
  import('./pages/onboarding').then((module) => ({ default: module.Onboarding })),
)
const SandboxPage = lazy(() =>
  import('./pages/sandbox').then((module) => ({ default: module.SandboxPage })),
)
const BackupsPage = lazy(() =>
  import('./pages/backups').then((module) => ({ default: module.BackupsPage })),
)
const WorldsPage = lazy(() =>
  import('./pages/worlds').then((module) => ({ default: module.WorldsPage })),
)
const PlayersPage = lazy(() =>
  import('./pages/players').then((module) => ({ default: module.PlayersPage })),
)
const SettingsPage = lazy(() =>
  import('./pages/settings').then((module) => ({ default: module.SettingsPage })),
)
const NetworkPage = lazy(() =>
  import('./pages/network').then((module) => ({ default: module.NetworkPage })),
)

export { Onboarding }

export function AppRoutes(): React.JSX.Element {
  return (
    <Routes>
      <Route path="/" element={<DashboardPage />} />
      <Route path="/console" element={<ConsolePage />} />
      <Route path="/players" element={<PlayersPage />} />
      <Route path="/configuration" element={<ConfigurationPage />} />
      <Route path="/sandbox" element={<SandboxPage />} />
      <Route path="/worlds" element={<WorldsPage />} />
      <Route path="/backups" element={<BackupsPage />} />
      <Route path="/installation" element={<InstallationPage />} />
      <Route path="/network" element={<NetworkPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<DashboardPage />} />
    </Routes>
  )
}
