import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { _electron as electron, expect, test } from '@playwright/test'

import { executable } from '../../src/main/abiotic/paths'

test('production renderer, secure bridge, navigation and persisted configuration', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'gate-electron-'))
  const instance = await electron.launch({
    args: ['.'],
    env: { ...process.env, GATE_TEST_USER_DATA: userData, ELECTRON_RENDERER_URL: '' },
  })
  try {
    const page = await instance.firstWindow()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await expect(page.getByRole('heading', { name: /Центр управления/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Установить сервер', exact: true })).toBeVisible()
    expect(await page.evaluate(() => typeof window.api?.server.start)).toBe('function')
    expect(await page.evaluate(() => 'require' in window)).toBe(false)
    expect(
      await instance.evaluate(({ app, BrowserWindow: browserWindow }) => {
        const pid = browserWindow.getAllWindows()[0].webContents.getOSProcessId()
        return app.getAppMetrics().find((metric) => metric.pid === pid)?.sandboxed
      }),
    ).toBe(true)
    await page.getByRole('button', { name: 'Перейти к панели', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Обзор комплекса' })).toBeVisible()
    await expect(page.locator('.server-glyph--idle')).toBeVisible()
    await expect(page.getByText(/^127\.0\.0\.1:\d+$/)).toBeVisible()
    await page.getByRole('link', { name: 'Настройки сервера', exact: true }).click()
    await page.getByLabel('Название сервера', { exact: true }).fill('Тестовая лаборатория')
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
    await expect(page.getByText('Параметры сохранены локально')).toBeVisible()
    const persisted = JSON.parse(
      await fs.readFile(path.join(userData, 'settings.json'), 'utf8'),
    ) as { config: { name: string } }
    expect(persisted.config.name).toBe('Тестовая лаборатория')
    await page.reload()
    await page.getByRole('button', { name: 'Перейти к панели', exact: true }).click()
    await expect(page.getByLabel('Название сервера', { exact: true })).toHaveValue(
      'Тестовая лаборатория',
    )
    for (const route of [
      'Консоль',
      'Игроки',
      'Резервные копии',
      'Установка и обновления',
      'Сетевая диагностика',
      'Настройки приложения',
    ]) {
      await page.getByRole('link', { name: route, exact: true }).first().click()
      await expect(page.getByRole('heading', { name: route, exact: true })).toBeVisible()
      if (route === 'Сетевая диагностика') {
        await expect(page.getByText(/^127\.0\.0\.1:\d+$/)).toBeVisible()
        await expect(page.getByText('Внешний адрес роутера')).toHaveCount(0)
      }
    }
    await page.getByRole('link', { name: 'Обзор', exact: true }).click()
    await expect(page.locator('.page-content')).toHaveCSS('opacity', '1')
    await page.screenshot({ path: 'test-results/dashboard.png', fullPage: true })
    expect(errors).toEqual([])
  } finally {
    await instance.close()
    await fs.rm(userData, { recursive: true, force: true })
  }
})

test('starts with an installed fixture and checks it through PowerShell', async () => {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'gate-installed-'))
  const directory = path.join(userData, 'Сервер с пробелами')
  const fixture = executable(directory)
  await fs.mkdir(path.dirname(fixture), { recursive: true })
  await fs.writeFile(fixture, 'fixture: never executed')
  await fs.writeFile(
    path.join(userData, 'settings.json'),
    JSON.stringify({
      schemaVersion: 1,
      directory,
      config: {},
      settings: { startServerOnLaunch: false, autoRestart: false, backupEnabled: false },
    }),
  )
  const instance = await electron.launch({
    args: ['.'],
    env: { ...process.env, GATE_TEST_USER_DATA: userData, ELECTRON_RENDERER_URL: '' },
  })
  try {
    const page = await instance.firstWindow()
    await expect(page.getByRole('heading', { name: /Обзор комплекса/ })).toBeVisible()
    const result = await page.evaluate(() => window.api?.server.getStatus())
    expect(result).toMatchObject({ ok: true, data: { status: 'stopped', ready: false } })
    await expect(page.getByRole('button', { name: 'Остановить', exact: true })).toBeDisabled()
    expect(await fs.readFile(fixture, 'utf8')).toBe('fixture: never executed')
  } finally {
    await instance.close()
    await fs.rm(userData, { recursive: true, force: true })
  }
})
