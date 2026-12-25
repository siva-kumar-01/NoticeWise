import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fixture } from './fixture.mjs'
import { existsSync } from 'node:fs'

test('faculty and student sessions stay separate on the same device', async ({ page }) => {
  test.skip(!existsSync('.tmp/site-build/server/index.js'), 'Run npm run build:site first')
  const { default: worker } = await import('../.tmp/site-build/server/index.js')
  const { env, headers, student, close } = fixture(false)
  delete headers['x-noticewise-membership']
  delete student['x-noticewise-membership']
  let identity = {}
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = chunks.length ? Buffer.concat(chunks) : undefined
    const request = new Request('http://127.0.0.1:' + server.address().port + req.url, {
      method: req.method,
      headers: { ...req.headers, ...identity },
      body,
    })
    const response = await worker.fetch(request, env)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await expect(page.getByRole('link', { name: 'Sign in with ChatGPT' })).toHaveAttribute(
      'href',
      '/signin-with-chatgpt?return_to=%2F',
    )
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '.tmp/public-login.png' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: '.tmp/public-phone.png' })
    await page.setViewportSize({ width: 1440, height: 940 })
    identity = student
    await page.reload()
    await expect(page.getByText('Join your university')).toBeVisible()
    await expect(page.locator('.notice')).toHaveCount(0)
    identity = headers
    await page.reload()
    await page.getByLabel('University name').fill('North University')
    await page.getByRole('button', { name: 'Register university' }).click()
    await expect(page.getByText('Faculty', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Members', exact: true }).click()
    await page.getByLabel('Member email').fill('student@example.test')
    await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('3')
    await page.getByRole('button', { name: 'Add member' }).click()
    await expect(page.getByText('student@example.test', { exact: true })).toBeVisible()
    await page.screenshot({ path: '.tmp/enrollment.png' })
    await page.getByRole('dialog').getByLabel('Close').click()
    await expect(page.getByText(/Student preview|Switch to student|Student settings/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Deadlines', exact: true })).toHaveCount(0)
    await page.getByLabel('Account menu').click()
    await expect(page.getByText(/Student preview|Switch to student|Student settings/)).toHaveCount(0)
    await page.getByLabel('Account menu').click()
    await page.getByText('Create notice').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('Try sample').click()
    await dialog.getByText('Generate draft').click()
    await expect(dialog.getByLabel('Published by')).toHaveValue('Alex Rao')
    await expect(dialog.getByLabel('Published by')).not.toBeEditable()
    await dialog.getByText('Review notice').click()
    await dialog.getByText('Publish notice').click()
    await expect(page.locator('.notice')).toHaveCount(1)
    await page.reload()
    await expect(page.locator('.notice')).toHaveCount(1)
    await expect(page.getByText('Create notice')).toBeVisible()
    identity = student
    await page.evaluate(() => {
      localStorage.setItem('nw-faculty', 'true')
      localStorage.setItem('nw-user-student%3Alocal-student:faculty', 'true')
    })
    await page.reload()
    await expect(page.getByText('Student', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Members', exact: true })).toHaveCount(0)
    await expect(page.getByText('Create notice')).toHaveCount(0)
    await expect(page.getByText('Switch to faculty')).toHaveCount(0)
    await expect(page.locator('.notice')).toHaveCount(1)
    await page.locator('.notice h3 button').click()
    await expect(page.getByRole('dialog').getByText('Revise notice')).toHaveCount(0)
    await page.getByRole('dialog').getByLabel('Close').click()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('dialog').getByText('Computer Science · Year 3')).toBeVisible()
    await expect(page.getByRole('dialog').getByLabel('Department')).toHaveCount(0)
    await page.getByRole('dialog').getByLabel('Close').click()
    await page.getByLabel('Account menu').click()
    await expect(page.getByText('Switch to faculty')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Sign out' })).toHaveAttribute(
      'href',
      '/signout-with-chatgpt?return_to=%2F',
    )
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    identity = {}
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.getByRole('link', { name: 'Sign in with ChatGPT' })).toBeVisible()
    await expect(page.locator('.notice')).toHaveCount(0)
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
      'Data Structures Lab Report',
    )
    expect(
      await page.evaluate(async () => {
        const names = await caches.keys()
        return (await Promise.all(names.map(async (key) => (await caches.open(key)).keys())))
          .flat()
          .some((item) => item.url.includes('/api/'))
      }),
    ).toBeFalsy()
  } finally {
    server.closeAllConnections()
    server.close()
    close()
  }
})
