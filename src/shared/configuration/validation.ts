import type { SandboxOption } from './options'
import { sandboxOptions } from './options'

function matchesOption(option: SandboxOption, value: number): boolean {
  if (option.options) return option.options.some((entry) => entry.value === value)

  return true
}

function withinRange(option: SandboxOption, value: number): boolean {
  if (option.min !== undefined && value < option.min) return false
  if (option.max !== undefined && value > option.max) return false

  return matchesOption(option, value)
}

function validateValue(option: SandboxOption, value: unknown): number | boolean {
  if (option.type === 'boolean') {
    if (typeof value !== 'boolean') throw new Error(`${option.key}: expected boolean`)

    return value
  }

  if (typeof value !== 'number' || !Number.isFinite(value) || !withinRange(option, value)) {
    throw new Error(`Invalid value for ${option.key}`)
  }

  return value
}

export function validateSandbox(values: Record<string, unknown>): Record<string, number | boolean> {
  const result: Record<string, number | boolean> = {}

  for (const [key, value] of Object.entries(values)) {
    const option = sandboxOptions.find((entry) => entry.key === key)

    if (!option) throw new Error(`Unknown parameter: ${key}`)
    result[key] = validateValue(option, value)
  }

  return result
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

export function filterOptions(category: string, search: string): SandboxOption[] {
  const query = search.toLowerCase()

  return sandboxOptions.filter(
    (option) =>
      (category === 'all' || option.category === category) &&
      `${option.key} ${option.label} ${option.description}`.toLowerCase().includes(query),
  )
}
