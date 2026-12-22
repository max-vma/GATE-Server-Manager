import path from 'node:path'

import {
  ADMIN_FILE_NAME,
  EXECUTABLE_RELATIVE,
  LOGS_RELATIVE,
  SANDBOX_FILE_NAME,
  SAVED_RELATIVE,
  WORLDS_RELATIVE,
} from './constants'

export function executable(root: string): string {
  return path.join(root, EXECUTABLE_RELATIVE)
}

export function saved(root: string): string {
  return path.join(root, SAVED_RELATIVE)
}

export function worlds(root: string): string {
  return path.join(root, WORLDS_RELATIVE)
}

export function logs(root: string): string {
  return path.join(root, LOGS_RELATIVE)
}

export function sandboxFile(root: string, world: string): string {
  return path.join(worlds(root), world, SANDBOX_FILE_NAME)
}

export function adminFile(root: string): string {
  return path.join(saved(root), 'SaveGames', 'Server', ADMIN_FILE_NAME)
}
