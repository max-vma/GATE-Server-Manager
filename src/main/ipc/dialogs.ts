import { dialog } from 'electron'

export async function saveDialog(defaultPath: string, extension: string): Promise<string | null> {
  const result = await dialog.showSaveDialog({
    defaultPath,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  })

  return result.canceled ? null : result.filePath
}

export async function openDialog(extension: string): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  })

  return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
}

export async function confirm(message: string): Promise<boolean> {
  const result = await dialog.showMessageBox({
    type: 'warning',
    message,
    buttons: ['Отмена', 'Продолжить'],
    defaultId: 0,
    cancelId: 0,
  })

  return result.response === 1
}
