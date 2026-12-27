import { app, dialog } from 'electron'

// Native directory integration belongs to the temporary desktop host.

export async function pickDirectory(title: string): Promise<string | null> {
  const response = await dialog.showOpenDialog({
    title,
    properties: ['openDirectory', 'createDirectory'],
  })

  return response.canceled || response.filePaths.length === 0 ? null : response.filePaths[0]
}

export async function confirmNonEmptyDirectory(): Promise<boolean> {
  const choice = await dialog.showMessageBox({
    type: 'warning',
    title: 'Папка не пуста',
    message:
      'В папке есть другие файлы. SteamCMD может заменить файлы с совпадающими именами. Рекомендуется отдельная пустая папка.',
    buttons: ['Выбрать другую', 'Использовать эту папку'],
    defaultId: 0,
    cancelId: 0,
  })

  return choice.response === 1
}

export function protectedRoots(settingsRoot: string): string[] {
  return [
    app.getAppPath(),
    settingsRoot,
    process.env.SystemRoot,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter((item): item is string => Boolean(item))
}
