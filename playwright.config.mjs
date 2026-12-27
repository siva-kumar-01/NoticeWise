import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
const channel =
  process.env.NOTICEWISE_BROWSER ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined)
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  reporter: process.env.GITHUB_ACTIONS ? [['list'], ['github']] : 'list',
  workers: 1,
  timeout: 45000,
  use: {
    channel,
    baseURL: 'http://127.0.0.1:4185',
    viewport: { width: 1440, height: 940 },
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node server/start.mjs',
    url: 'http://127.0.0.1:4185',
    env: { PORT: '4185', NOTICEWISE_DATA: '.tmp/' + randomUUID() },
    reuseExistingServer: false,
  },
})
