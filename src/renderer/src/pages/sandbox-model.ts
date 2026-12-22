import { type SandboxCategory, type SandboxOption, sandboxOptions } from '../../../shared/sandbox'
import type { SandboxDocument } from '../../../shared/types'

export type SandboxValues = Record<string, number | boolean>

export interface SandboxEditing {
  data: SandboxDocument
  values: SandboxValues
}

export const CATEGORIES: Record<SandboxCategory, string> = {
  players: 'Игроки и персонажи',
  survival: 'Выживание',
  enemies: 'Противники',
  resources: 'Ресурсы',
  world: 'Мир',
  building: 'Строительство',
  other: 'Прочее',
}

export function filterOptions(category: string, search: string): SandboxOption[] {
  const query = search.toLowerCase()

  return sandboxOptions.filter(
    (option) =>
      (category === 'all' || option.category === category) &&
      `${option.key} ${option.label} ${option.description}`.toLowerCase().includes(query),
  )
}

export function originalValue(option: SandboxOption, stored: string | undefined): number | boolean {
  if (stored === undefined) return option.defaultValue
  if (option.type === 'boolean') return stored.toLowerCase() === 'true'

  return Number(stored)
}

export function rowLabel(option: SandboxOption, language: string): string {
  if (language === 'en') return option.key.replace(/([a-z])([A-Z])/g, '$1 $2')

  return option.label
}
