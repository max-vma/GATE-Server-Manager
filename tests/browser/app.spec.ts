import { type ChildProcess, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'

import { type BrowserContext, expect, test } from '@playwright/test'

import { executable, sandboxFile, saved } from '../../src/main/abiotic'
import { atomicWrite } from '../../src/main/infra/filesystem'
import { temporaryDirectory } from '../fixtures/temporary-directory'

let root: string
let data: string
let game: string
let url: string
let child: ChildProcess
let exited: Promise<number | null>
let session: Awaited<ReturnType<BrowserContext['storageState']>> | undefined
const adminPassword = 'browser-admin-fixture'
test.describe.configure({ mode: 'serial' })

test.beforeEach(async ({ context }) => {
  if (session) {
    await context.addCookies(session.cookies)
  }
})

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
  const backupDirectory = path.join(root, 'backups')

  url = `http://127.0.0.1:${port}`
  await fs.mkdir(backupDirectory)
  await atomicWrite(executable(game), 'fixture executable: never started')
  await atomicWrite(
    sandboxFile(game, 'Cascade'),
    '[SandboxSettings]\nEnemyHealthMultiplier=1\nUnknown=preserved\n',
  )
  await atomicWrite(
    config,
    JSON.stringify({ dataDirectory: data, serverDirectory: game, backupDirectory, http: { port } }),
  )
  await startFixture()
})

async function startFixture(): Promise<void> {
  child = spawn(
    process.execPath,
    [path.resolve('out/backend/index.js'), '--config', path.join(root, 'backend.json')],
    {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    },
  )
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
}

async function stopFixture(): Promise<void> {
  if (child.connected) {
    child.send('shutdown')
    await exited
  }
}

test.afterAll(async () => {
  await stopFixture()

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
  await expect(page.getByText('Backend подключён', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Название сервера', { exact: true })).toHaveValue(
    'Retained after login',
  )
  expect(errors).toEqual([])
  session = await context.storageState()
})

test('persisted configuration, navigation and stopped fixture without a native bridge', async ({
  page,
}) => {
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'Обзор комплекса' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Остановить', exact: true })).toBeDisabled()
  expect(await page.evaluate(() => 'require' in window || 'api' in window)).toBe(false)
  for (const route of [
    'Настройки сервера',
    'Консоль',
    'Игроки',
    'Резервные копии',
    'Установка и обновления',
    'Сетевая диагностика',
    'Настройки приложения',
  ]) {
    await page.getByRole('link', { name: route, exact: true }).first().click()
    await expect(page.getByRole('heading', { name: route, exact: true })).toBeVisible()
  }
  await page.getByRole('link', { name: 'Настройки сервера', exact: true }).click()
  await expect(page.getByLabel('Название сервера', { exact: true })).toHaveValue('First-tab update')
  await page.reload()
  await expect(page.getByLabel('Название сервера', { exact: true })).toHaveValue('First-tab update')
  expect(await fs.readFile(executable(game), 'utf8')).toBe('fixture executable: never started')
})

test('browser backup, cancelled restore and confirmed restore preserve pre-restore data', async ({
  page,
}) => {
  const file = path.join(saved(game), 'acceptance-fixture.txt')
  await atomicWrite(file, 'original fixture')
  await page.goto(`${url}/#/backups`)
  await page.getByRole('button', { name: 'Создать копию', exact: true }).click()
  const manual = page.getByRole('row').filter({ hasText: 'Вручную' })
  await expect(manual).toHaveCount(1)
  await fs.writeFile(file, 'changed fixture')
  await manual.getByRole('button', { name: 'Восстановить', exact: true }).click()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  expect(await fs.readFile(file, 'utf8')).toBe('changed fixture')
  await manual.getByRole('button', { name: 'Восстановить', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить', exact: true }).click()
  await expect.poll(() => fs.readFile(file, 'utf8')).toBe('original fixture')
  await expect(page.getByRole('row').filter({ hasText: 'Перед восстановлением' })).toHaveCount(1)
})

test('external INI edits reject a stale browser form without overwriting unknown lines', async ({
  page,
}) => {
  await page.goto(`${url}/#/sandbox`)
  const input = page.locator('input#EnemyHealthMultiplier')
  await expect(input).toHaveValue('2')
  await input.fill('3')
  const file = sandboxFile(game, 'Cascade')
  const external = '[SandboxSettings]\nEnemyHealthMultiplier=4\nUnknown=external-preserved\n'
  await fs.writeFile(file, external)
  const rejected = page.waitForResponse(async (response) => {
    if (!response.url().includes('/api/operations/') || response.request().method() !== 'GET') {
      return false
    }
    const body = (await response.json()) as {
      operation?: { result?: { error?: { code: string } } }
    }
    return body.operation?.result?.error?.code === 'EXTERNAL_CHANGE'
  })
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await rejected
  expect(await fs.readFile(file, 'utf8')).toBe(external)
  await expect(input).toHaveValue('3')
})

test('network reconnect and backend restart keep a dirty draft without replaying commands', async ({
  page,
  context,
}) => {
  await page.goto(`${url}/#/configuration`)
  await expect(page.getByText('Backend подключён', { exact: true })).toBeVisible()
  await page.getByLabel('Название сервера', { exact: true }).fill('Offline retained draft')
  const commands: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/commands/')) {
      commands.push(request.url())
    }
  })
  await context.setOffline(true)
  await expect(
    page.getByText('Соединение потеряно. Изменяющие команды не повторяются.', { exact: true }),
  ).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('Backend подключён', { exact: true })).toBeVisible({ timeout: 15000 })
  await expect(page.getByLabel('Название сервера', { exact: true })).toHaveValue(
    'Offline retained draft',
  )
  await stopFixture()
  await startFixture()
  await page.getByRole('button', { name: 'Подключиться снова', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Операция не выполнена' })
    .getByRole('button', { name: 'Закрыть', exact: true })
    .first()
    .click()
  await expect(page.getByRole('heading', { name: 'Вход администратора' })).toBeVisible()
  await page.getByLabel('Пароль администратора', { exact: true }).fill(adminPassword)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByText('Backend подключён', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Название сервера', { exact: true })).toHaveValue(
    'Offline retained draft',
  )
  expect(commands).toEqual([])
  const persisted = JSON.parse(await fs.readFile(path.join(data, 'settings.json'), 'utf8')) as {
    config: { name: string }
  }
  expect(persisted.config.name).toBe('First-tab update')
  expect(await fs.readFile(path.join(data, 'logs/main.log'), 'utf8')).not.toContain(
    'private-game-fixture',
  )
})

test('remembered browser login survives backend restart and is revoked by logout', async ({
  page,
}) => {
  await page.goto(`${url}/#/configuration`)
  await expect(page.getByRole('heading', { name: 'Вход администратора' })).toBeVisible()
  await page.getByLabel('Пароль администратора', { exact: true }).fill(adminPassword)
  await page.getByLabel('Запомнить вход на этом компьютере', { exact: true }).check()
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByText('Backend подключён', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.cookie)).not.toContain('gate_remember')
  await stopFixture()
  await startFixture()
  await page.reload()
  await expect(page.getByText('Backend подключён', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Название сервера', { exact: true })).toHaveValue('First-tab update')
  await page.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Вход администратора' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Вход администратора' })).toBeVisible()
  expect(await fs.readdir(path.join(data, 'remembered-devices'))).toEqual([])
})
