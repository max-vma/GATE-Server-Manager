import type { Result } from '../../../shared/types'
import { createRequestId } from './request-id'
import { type ClientOperation, failure, http, HttpFailure } from './transport'

export function selectFile(kind: 'sandbox' | 'worlds'): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')

    input.type = 'file'
    input.accept = kind === 'sandbox' ? '.ini' : '.zip'
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true })
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.click()
  })
}

export async function upload<T>(kind: 'sandbox' | 'worlds'): Promise<Result<T | null>> {
  const file = await selectFile(kind)

  if (!file) {
    return { ok: true, data: null }
  }

  if (file.size > (kind === 'sandbox' ? 2 * 1024 ** 2 : 256 * 1024 ** 2)) {
    return failure('TRANSFER_LIMIT', 'Файл превышает допустимый размер.')
  }

  const requestId = createRequestId()

  try {
    const response = await http.request<{ operation: ClientOperation }>(
      `/api/files/${kind}/import`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Request-ID': requestId },
        body: file,
      },
    )

    return await http.wait<T>(response.operation)
  } catch (error) {
    if (error instanceof HttpFailure) {
      return error.result
    }

    try {
      const response = await http.request<{ operation: ClientOperation }>(
        `/api/requests/${requestId}`,
      )

      return await http.wait<T>(response.operation)
    } catch {
      return failure(
        'REQUEST_UNCERTAIN',
        `Загрузка прервана. Проверьте состояние перед повтором. ID: ${requestId}`,
      )
    }
  }
}

export async function download(
  kind: 'sandbox' | 'worlds' | 'backups' | 'logs',
  id?: string,
): Promise<Result<void>> {
  try {
    const prepared = await http.mutate<{ downloadId: string }>(`/api/files/${kind}/export`, { id })

    if (!prepared.ok) {
      return prepared
    }

    const link = document.createElement('a')

    link.href = `/api/downloads/${prepared.data.downloadId}`
    link.download = ''
    document.body.append(link)
    link.click()
    link.remove()

    return { ok: true, data: undefined }
  } catch {
    return failure('CONNECTION', 'Не удалось подготовить скачивание.')
  }
}
