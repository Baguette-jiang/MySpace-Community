import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
const root = resolve('.local/e2e', crypto.randomUUID())
const baseURL = 'http://127.0.0.1:48742'
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 40000,
  expect: { timeout: 5000 },
  reporter: 'list',
  use: {
    actionTimeout: 6000,
    baseURL,
    channel:
      process.env.BROWSER_CHANNEL ||
      (process.platform === 'win32' &&
      !existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
        ? 'msedge'
        : 'chrome'),
    headless: true,
    locale: 'zh-CN',
    viewport: { width: 1440, height: 940 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: '"' + process.execPath + '" server/main.ts',
    url: baseURL + '/api/health',
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'test',
      MYSPACE_SYNC_TEST: 'loopback',
      MYSPACE_COMMUNITY_PORT: '48742',
      MYSPACE_COMMUNITY_DATA: root,
      MYSPACE_COMMUNITY_BACKUPS: resolve(root, 'backups'),
    },
  },
})
