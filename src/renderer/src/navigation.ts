import {
  Archive,
  Database,
  Download,
  FlaskConical,
  LayoutDashboard,
  type LucideIcon,
  Network,
  Settings2,
  SlidersHorizontal,
  Terminal,
  Users,
} from 'lucide-react'

export interface NavItem {
  path: string
  label: string
  icon: LucideIcon
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const navigation: NavGroup[] = [
  {
    label: 'УПРАВЛЕНИЕ',
    items: [
      { path: '/', label: 'Обзор', icon: LayoutDashboard },
      { path: '/console', label: 'Консоль', icon: Terminal },
      { path: '/players', label: 'Игроки', icon: Users },
    ],
  },
  {
    label: 'КОНФИГУРАЦИЯ',
    items: [
      { path: '/configuration', label: 'Настройки сервера', icon: Settings2 },
      { path: '/sandbox', label: 'Параметры мира', icon: FlaskConical },
      { path: '/worlds', label: 'Сохранения', icon: Database },
      { path: '/backups', label: 'Резервные копии', icon: Archive },
    ],
  },
  {
    label: 'СИСТЕМА',
    items: [
      { path: '/installation', label: 'Установка и обновления', icon: Download },
      { path: '/network', label: 'Сетевая диагностика', icon: Network },
      { path: '/settings', label: 'Настройки приложения', icon: SlidersHorizontal },
    ],
  },
]

export function routeTitle(pathname: string): string {
  return (
    navigation.flatMap((group) => group.items).find((item) => item.path === pathname)?.label ??
    'Обзор'
  )
}
