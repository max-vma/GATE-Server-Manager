import { dialog } from 'electron'

import { WORLD_SAVE_INSTRUCTION } from '../abiotic'
import type { ServerProcessService } from '../server'

export async function confirmServerStop(
  server: Pick<ServerProcessService, 'active' | 'forceStop'>,
): Promise<void> {
  const isActive = (): boolean => server.active

  if (!isActive()) return

  const answer = await dialog.showMessageBox({
    type: 'warning',
    title: 'Остановка сервера',
    message: WORLD_SAVE_INSTRUCTION,
    detail:
      'После сохранения нажмите «Остановить сервер». Процесс будет завершён принудительно. Приложение не сохраняет мир; несохранённый прогресс может быть потерян.',
    buttons: ['Отмена', 'Остановить сервер'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  })

  if (answer.response === 1 && isActive()) await server.forceStop()
}
