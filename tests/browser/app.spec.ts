import { type ChildProcess, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'

import { expect, test } from '@playwright/test'

import { executable, sandboxFile } from '../../src/main/abiotic'
import { atomicWrite } from '../../src/main/infra/filesystem'
import { temporaryDirectory } from '../fixtures/temporary-directory'

let root: string
let data: string
let game: string
let url: string
let child: ChildProcess
let exited: Promise<number | null>
const adminPassword = 'browser-admin-fixture'

async function freePort(): Promise<number> {
  const server = net.createServer()

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()

  if (!address || typeof address === 'string') {
    throw new Error('Missing fixture port')
  }

  await new Promise<void>((resolve) => server.close(() => resolve()))

  return address.port
}

test.beforeAll(async () => {
  root = await temporaryDirectory('gate-browser-')
  data = path.join(root, 'data')
  game = path.join(root, 'synthetic game')
  const config = path.join(root, 'backend.json')
  const port = await freePort()

  url = `http://127.0.0.1:${port}`
  await atomicWrite(executable(game), 'fixture executable: never started')
  await atomicWrite(
    sandboxFile(game, 'Cascade'),
    '[SandboxSettings]\nEnemyHealthMultiplier=1\nUnknown=preserved\n',
  )
  await atomicWrite(
    config,
    JSON.stringify({ dataDirectory: data, serverDirectory: game, http: { port } }),
  )
  child = spawn(process.execPath, [path.resolve('out/backend/index.js'), '--config', config], {
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  })
  let output = ''
  const ready = new Promise<void>((resolve, reject) => {
    const append = (chunk: Buffer): void => {
      output += chunk.toString()

      if (output.includes('GATE backend initialized;')) {
        resolve()
      }
    }

    child.stdout?.on('data', append)
    child.stderr?.on('data', append)
    child.once('error', reject)
    child.once('exit', () => reject(new Error(`Fixture startup failed: ${output}`)))
  })

  exited = new Promise((resolve) => child.once('exit', resolve))
  await ready
})

test.afterAll(async () => {
  if (child.connected) {
    child.send('shutdown')
    await exited
  }

  if (root) {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('browser setup, secret-free config, second tab, draft protection and download without preload', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'Настройка администратора' })).toBeVisible()
  await page
    .getByLabel('Локальный токен настройки')
    .fill(await fs.readFile(path.join(data, 'admin-setup-token'), 'utf8'))
  await page.getByLabel('Пароль администратора').fill(adminPassword)
  await page.getByRole('button', { name: 'Создать администратора' }).click()
  await expect(page.getByText('Backend подключён', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => 'api' in window)).toBe(false)
  await page.getByRole('link', { name: 'Настройки сервера', exact: true }).click()
  await page.getByLabel('Название сервера', { exact: true }).fill('Browser fixture facility')
  await page.getByLabel('Пароль сервера', { exact: true }).fill('private-game-fixture')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Пароль сервера', { exact: true })).toHaveValue('')
  const snapshot = await page.request.get(`${url}/api/snapshot`)

  expect(await snapshot.text()).not.toContain('private-game-fixture')
  expect(await snapshot.text()).not.toContain('"password":')
  const second = await context.newPage()

  await second.goto(`${url}/#/configuration`)
  await expect(second.getByLabel('Название сервера', { exact: true })).toHaveValue(
    'Browser fixture facility',
  )
  await second.getByLabel('Название сервера', { exact: true }).fill('Unsaved second-tab draft')
  await page.getByLabel('Название сервера', { exact: true }).fill('First-tab update')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByText('Параметры сохранены локально', { exact: true })).toBeVisible()
  await expect(second.getByLabel('Название сервера', { exact: true })).toHaveValue(
    'Unsaved second-tab draft',
  )
  await second.getByRole('link', { name: 'Консоль', exact: true }).click()
  await expect(second.getByRole('dialog', { name: 'Подтверждение' })).toBeVisible()
  await second.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(second.getByLabel('Название сервера', { exact: true })).toHaveValue(
    'Unsaved second-tab draft',
  )
  await page.getByRole('link', { name: 'Консоль', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Консоль', exact: true })).toBeVisible()
  const downloaded = page.waitForEvent('download')

  await page.getByRole('button', { name: /Экспорт/ }).click()
  const download = await downloaded

  expect(download.suggestedFilename()).toBe('GATE-logs.txt')
  await download.delete()
  await second.close()
  await page.getByRole('link', { name: 'Параметры мира', exact: true }).click()
  const chosen = page.waitForEvent('filechooser')

  await page.getByRole('button', { name: 'Импорт', exact: true }).click()
  await (
    await chosen
  ).setFiles({
    name: 'SandboxSettings.ini',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('[SandboxSettings]\nEnemyHealthMultiplier=2\n'),
  })
  await expect
    .poll(() => fs.readFile(sandboxFile(game, 'Cascade'), 'utf8'))
    .toContain('EnemyHealthMultiplier=2')
  expect(await fs.readFile(sandboxFile(game, 'Cascade'), 'utf8')).toContain('Unknown=preserved')
  await page.getByRole('link', { name: 'Настройки сервера', exact: true }).click()
  await page.getByLabel('Название сервера', { exact: true }).fill('Retained after login')
  await page.getByRole('button', { name: 'Выйти', exact: true }).click()
  await page.getByLabel('Пароль администратора', { exact: true }).fill(adminPassword)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByLabel('Название сервера', { exact: true })).toHaveValue(
    'Retained after login',
  )
  expect(errors).toEqual([])
})
