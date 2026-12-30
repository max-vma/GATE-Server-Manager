import { type ChildProcess, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'

import { expect, type Page, test } from '@playwright/test'
import { build } from 'vite'

import { executable } from '../../src/main/abiotic'
import { exists } from '../../src/main/infra/filesystem'
import { temporaryDirectory } from '../fixtures/temporary-directory'

let root: string
let child: ChildProcess | undefined
let exited: Promise<number | null>
let url: string
const output = path.resolve(`out/installation-fixture-${process.pid}`)

async function expectFailure(page: Page, code: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Операция не выполнена' })
  await expect(dialog).toBeVisible()
  await dialog.getByText('Технические подробности', { exact: true }).click()
  await expect(dialog.locator('pre')).toContainText(code)
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).first().click()
  await expect(
    page.getByText('Operation failed. Check backend logs.', { exact: true }),
  ).toBeVisible()
}

test.beforeAll(async () => {
  root = await temporaryDirectory('gate-install-browser-')
  const base = path.join(root, 'Менеджер с пробелами')
  const listener = net.createServer()
  await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve))
  const address = listener.address()
  if (!address || typeof address === 'string') throw new Error('No fixture port')
  const port = address.port
  await new Promise<void>((resolve) => listener.close(() => resolve()))
  await build({
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    build: { ssr: 'tests/fixtures/installation-backend.ts', outDir: output, target: 'node24' },
  })
  child = spawn(
    process.execPath,
    [path.join(output, 'installation-backend.js'), base, String(port)],
    {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    },
  )
  exited = new Promise((resolve) => child!.once('exit', resolve))
  let text = ''
  await new Promise<void>((resolve, reject) => {
    const append = (chunk: Buffer): void => {
      text += chunk.toString()
      if (text.includes('Fixture ready:')) resolve()
    }
    child!.stdout!.on('data', append)
    child!.stderr!.on('data', append)
    child!.once('error', reject)
    child!.once('exit', () => reject(new Error(`Fixture exited: ${text}`)))
  })
  url = `http://127.0.0.1:${port}`
})

test.afterAll(async () => {
  if (child?.connected) {
    child.send('shutdown')
    await exited
  }
  if (root) await fs.rm(root, { recursive: true, force: true })
  await fs.rm(output, { recursive: true, force: true })
})

test('automatic path, explicit install, progress, cancellation, error and retry without game launch', async ({
  page,
}) => {
  const base = path.join(root, 'Менеджер с пробелами')
  const server = path.join(base, 'server')
  await page.addInitScript(() => {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  })
  await page.goto(url)
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined')
  await page.getByLabel('Пароль администратора').fill('installation-admin-fixture')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Место для вашего сервера' })).toBeVisible()
  await expect(page.getByText(server, { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Изменить', exact: true })).toHaveCount(0)
  expect(await fs.readdir(server)).toEqual([])
  expect(await exists(path.join(base, 'steamcmd'))).toBe(false)
  await page.getByRole('button', { name: 'Установить сервер', exact: true }).click()
  await expect(page.getByText('Fixture download', { exact: true })).toBeVisible()
  await expect(page.getByText('25.0%', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expectFailure(page, 'CANCELLED')
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expectFailure(page, 'INSTALL_FAILED')
  await expect(page.getByRole('button', { name: 'Повторить', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Подготовка комплекса' })).toBeVisible()
  expect(await fs.readFile(executable(server), 'utf8')).toBe('mock game: never executed')
  expect(await exists(path.join(base, 'data', 'process.json'))).toBe(false)
  await page.getByRole('button', { name: 'Перейти к панели', exact: true }).click()
  await page.getByRole('link', { name: 'Установка и обновления', exact: true }).click()
  await expect(page.getByText(server, { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Выбрать папку' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Подключить существующий сервер' })).toHaveCount(0)
})
