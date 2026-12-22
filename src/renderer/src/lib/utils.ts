import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

export function isNil(value: unknown): value is null | undefined {
  return value === null || value === undefined
}

export function bytes(value: number | null | undefined): string {
  if (isNil(value)) return '—'
  if (value < 1024) return `${value} B`
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  const index = Math.min(3, Math.floor(Math.log(value) / Math.log(1024)) - 1)

  return `${(value / 1024 ** (index + 1)).toFixed(1)} ${units[index]}`
}

export function duration(ms: number | null | undefined): string {
  if (isNil(ms)) return '—'
  const seconds = Math.floor(ms / 1000)

  return `${Math.floor(seconds / 3600)
    .toString()
    .padStart(2, '0')}:${Math.floor((seconds / 60) % 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
}

export function date(value: string): string {
  return new Date(value).toLocaleString()
}
